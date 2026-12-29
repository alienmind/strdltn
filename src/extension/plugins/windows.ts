// The windows of the master plugins: an editor tab, or a tab of the user's browser for a plugin that uses the camera or
// the screen, which VS Code gives to no webview. One window per plugin; it belongs to the song it was opened from.
import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import { accessOf, type InstalledPlugin } from '../../shared/plugins';
import type { FromPluginPanel, ToPluginPanel } from '../../shared/pluginPanel';
import type { PluginLibrary } from './library';
import { PluginPageServer } from './pageServer';

export interface PluginWindow {
	readonly plugin: InstalledPlugin;
	send(messages: Uint8Array[]): void;
	/** Brings it to the front, or opens the browser's tab when none is open. */
	show(): Promise<void>;
	close(): void;
}

export interface PluginWindowEvents {
	message(data: Uint8Array): void;
	/** The user closed it. */
	closed(): void;
}

const ADDRESS_KEY = 'strdltn.plugins.address';

export class PluginWindows implements vscode.Disposable {
	private server: Promise<PluginPageServer> | undefined;

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly library: PluginLibrary,
		private readonly output: vscode.OutputChannel,
	) {}

	async open(plugin: InstalledPlugin, events: PluginWindowEvents): Promise<PluginWindow> {
		return accessOf(plugin.features).length ? this.inBrowser(plugin, events) : this.inTab(plugin, events);
	}

	/** Where the browser finds the page of an open plugin. For the integration test, which brings its own browser. */
	address: string | undefined;

	dispose(): void {
		void this.server?.then((server) => server.close());
	}

	private async inTab(plugin: InstalledPlugin, events: PluginWindowEvents): Promise<PluginWindow> {
		const html = new TextDecoder().decode(await vscode.workspace.fs.readFile(this.library.page(plugin)));
		const dist = vscode.Uri.joinPath(this.context.extensionUri, 'dist');
		const panel = vscode.window.createWebviewPanel('strdltn.plugin', plugin.name, vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [dist] });
		const post = (message: ToPluginPanel) => void panel.webview.postMessage(message);
		panel.webview.onDidReceiveMessage((message: FromPluginPanel) => {
			if (message.type === 'ready') post({ type: 'open', html });
			else if (message.type === 'page' && ArrayBuffer.isView(message.data)) events.message(message.data);
		});
		panel.onDidDispose(() => events.closed());
		panel.webview.html = tabHtml(panel.webview, dist);
		return {
			plugin,
			send: (messages) => post({ type: 'messages', messages }),
			show: () => Promise.resolve(panel.reveal()),
			close: () => panel.dispose(),
		};
	}

	private async inBrowser(plugin: InstalledPlugin, events: PluginWindowEvents): Promise<PluginWindow> {
		this.server ??= this.startServer().catch((error: unknown) => {
			this.server = undefined;
			throw error;
		});
		const server = await this.server;
		const address = server.serve(plugin.id, {
			title: `${plugin.name} - strdltn`,
			file: this.library.page(plugin).fsPath,
			access: accessOf(plugin.features),
			message: events.message,
			connection: (connected) => {
				if (!connected) events.closed();
			},
		});
		this.address = address;
		return {
			plugin,
			send: (messages) => messages.forEach((message) => server.send(plugin.id, message)),
			show: async () => {
				if (server.connected(plugin.id)) return void vscode.window.showInformationMessage(`strdltn: ${plugin.name} is open in a tab of your browser.`);
				await vscode.env.openExternal(vscode.Uri.parse(address, true));
			},
			close: () => server.drop(plugin.id),
		};
	}

	/**
	 * The port stays the same for every window of VS Code, and a second window, which finds it in use, keeps one of its
	 * own per workspace: the browser keeps the plugin's files and the camera's permission by the port.
	 */
	private async startServer(): Promise<PluginPageServer> {
		const { globalState, workspaceState } = this.context;
		const kept = globalState.get<{ port: number; token: string }>(ADDRESS_KEY);
		const token = kept?.token ?? randomBytes(24).toString('base64url');
		const own = workspaceState.get<number>(ADDRESS_KEY);
		const server = new PluginPageServer({
			ports: [kept?.port, own].filter((port) => port !== undefined),
			token,
			dist: vscode.Uri.joinPath(this.context.extensionUri, 'dist').fsPath,
			log: (line) => this.output.appendLine(line),
		});
		const port = await server.listen();
		if (!kept) await globalState.update(ADDRESS_KEY, { port, token });
		else if (port !== kept.port) await workspaceState.update(ADDRESS_KEY, port);
		this.output.appendLine(`plugins: pages for the browser on 127.0.0.1:${port}`);
		return server;
	}
}

/**
 * The plugin's page is one file with its script and style inside, and a frame made from text follows the policy of the page
 * around it: so inline scripts are allowed here, and no address of any kind.
 */
function tabHtml(webview: vscode.Webview, dist: vscode.Uri): string {
	const file = (name: string) => webview.asWebviewUri(vscode.Uri.joinPath(dist, name));
	const csp = [`default-src 'none'`, `script-src ${webview.cspSource} 'unsafe-inline' blob:`, `worker-src blob:`, `style-src ${webview.cspSource} 'unsafe-inline'`, `img-src data: blob:`, `media-src data: blob:`, `font-src data:`].join('; ');
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="${file('plugin-page.css')}">
</head>
<body><script src="${file('plugin-page.js')}"></script></body>
</html>`;
}
