// The windows of the master plugins: an editor tab, or a tab of the user's browser for a plugin that uses the camera or
// the screen, which VS Code gives to no webview. One window per plugin; it belongs to the song it was opened from.
import { desktop } from '#desktop';
import { desk, disk, type Disposable, home, type Log, notices, stores, views } from '#host';
import { accessOf, type InstalledPlugin } from '../../shared/plugins';
import type { FromPluginPanel, ToPluginPanel } from '../../shared/pluginPanel';
import type { PluginLibrary } from './library';
import type { PluginPageServer } from '../../desktop/pageServer';
import { newToken } from '../../shared/token';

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

/**
 * The plugin's page is one file with its script and style inside, and a frame made from text follows the policy of the page
 * around it: so inline scripts are allowed here, and no address of any kind.
 */
const TAB_POLICY = {
	'script-src': "'self' 'unsafe-inline' blob:",
	'worker-src': 'blob:',
	'img-src': 'data: blob:',
	'media-src': 'data: blob:',
	'font-src': 'data:',
};

export class PluginWindows implements Disposable {
	private server: Promise<PluginPageServer> | undefined;

	constructor(
		private readonly library: PluginLibrary,
		private readonly output: Log,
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
		const html = await disk.text(this.library.page(plugin));
		const panel = views.tab({ kind: 'strdltn.plugin', title: plugin.name, beside: true, keep: true });
		const post = (message: ToPluginPanel) => void panel.page.post(message);
		panel.page.hear((message: FromPluginPanel) => {
			if (message.type === 'ready') post({ type: 'open', html });
			else if (message.type === 'page' && ArrayBuffer.isView(message.data)) events.message(message.data);
		});
		panel.onClose(() => events.closed());
		panel.page.load({ name: 'plugin-page', body: '', policy: TAB_POLICY });
		return {
			plugin,
			send: (messages) => post({ type: 'messages', messages }),
			show: () => Promise.resolve(panel.reveal()),
			close: () => panel.close(),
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
			file: this.library.page(plugin).disk,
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
				if (server.connected(plugin.id)) return void notices.tell(`strdltn: ${plugin.name} is open in a tab of your browser.`);
				await desk.browse(address);
			},
			close: () => server.drop(plugin.id),
		};
	}

	/**
	 * The port stays the same for every window of VS Code, and a second window, which finds it in use, keeps one of its
	 * own per workspace: the browser keeps the plugin's files and the camera's permission by the port.
	 */
	private async startServer(): Promise<PluginPageServer> {
		if (!desktop) throw new Error('a plugin that uses the camera or the screen needs the desktop version');
		const kept = stores.user.get<{ port: number; token: string }>(ADDRESS_KEY);
		const token = kept?.token ?? newToken();
		const own = stores.project.get<number>(ADDRESS_KEY);
		const server = new desktop.PluginPageServer({
			ports: [kept?.port, own].filter((port) => port !== undefined),
			token,
			dist: home.tool.at('dist').disk,
			log: (line) => this.output.line(line),
		});
		const port = await server.listen();
		if (!kept) await stores.user.set(ADDRESS_KEY, { port, token });
		else if (port !== kept.port) await stores.project.set(ADDRESS_KEY, port);
		this.output.line(`plugins: pages for the browser on 127.0.0.1:${port}`);
		return server;
	}
}
