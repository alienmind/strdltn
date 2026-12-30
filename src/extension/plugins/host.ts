// The master plugins of the open songs: what a song's comments say (src/shared/masterChain.ts) goes to the engine that
// plays it, a plugin's state goes back into the comments, and the messages of its page go both ways.
import * as vscode from 'vscode';
import { type ChainPlugin, nextSlot, readChain, removePluginEdits, setPluginEdits } from '../../shared/masterChain';
import type { FromPlugins, InstalledPlugin, ToPlugins } from '../../shared/plugins';
import type { TextEdit } from '../../shared/songHeader';
import type { Session } from '../session';
import type { SongSessions } from '../songSessions';
import type { PluginLibrary } from './library';
import type { PluginWindow, PluginWindows } from './windows';

interface OpenWindow {
	window: PluginWindow;
	document: vscode.TextDocument;
	slot: number;
	/** The page's first message, which asks the plugin for all it has to show: said again to a plugin that starts later. */
	hello?: Uint8Array;
}

export interface MasterPluginsDeps {
	sessions: SongSessions;
	library: PluginLibrary;
	windows: PluginWindows;
	output: vscode.OutputChannel;
}

const EMPTY: ToPlugins = { type: 'plugins', chain: [], open: [] };
/** After an edit, wait until the typing stops. */
const EDIT_MS = 300;

export class MasterPlugins implements vscode.Disposable {
	private readonly windows = new Map<string, OpenWindow>();
	/** The chain each engine has, as text. */
	private readonly sent = new WeakMap<Session, string>();
	private readonly timers = new Map<vscode.TextDocument, ReturnType<typeof setTimeout>>();
	/** The missing plugins the user was told of, by song and id. */
	private readonly told = new Set<string>();
	private readonly disposables: vscode.Disposable[] = [];
	/** The last status of each plugin that an engine sent, by id. For the integration test. */
	readonly status = new Map<string, Extract<FromPlugins, { type: 'pluginStatus' }>>();

	constructor(private readonly deps: MasterPluginsDeps) {
		this.disposables.push(
			deps.library.onDidChange(() => this.syncAll()),
			vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
				if (contentChanges.length && this.sessionsOf(document).length) this.syncSoon(document);
			}),
		);
	}

	dispose(): void {
		for (const timer of this.timers.values()) clearTimeout(timer);
		for (const { window } of this.windows.values()) window.close();
		this.disposables.forEach((d) => d.dispose());
	}

	/** An engine is loaded, started or stopped: the plugins run in the engine that plays, else in the one used last. */
	follow(session: Session): void {
		this.sync(session.document);
	}

	/** An engine's page loaded again: it has nothing of what it was sent. */
	ready(session: Session): void {
		this.sent.delete(session);
		this.sync(session.document);
	}

	syncAll(): void {
		for (const document of new Set([...this.deps.sessions.all].map((session) => session.document))) this.sync(document);
	}

	/** The chain for the engine `session`, as the engine page needs it when it starts the song. */
	messageFor(session: Session): ToPlugins {
		const { document, panel } = session;
		if (this.engineOf(document) !== session) return EMPTY;
		const chain = readChain(document.getText()).flatMap((entry) => {
			const plugin = this.deps.library.find(entry.id);
			if (!plugin) return [];
			const { slot, id, state, off } = entry;
			return [{ slot, id, url: panel.webview.asWebviewUri(this.deps.library.wasm(plugin)).toString(), ...(state ? { state } : {}), ...(off ? { off } : {}) }];
		});
		const open = [...this.windows.values()].filter((window) => window.document === document).map((window) => window.slot);
		return { type: 'plugins', chain, open };
	}

	/** What an engine says of its plugins. */
	receive(session: Session, message: FromPlugins): void {
		if (this.engineOf(session.document) !== session) return;
		const open = [...this.windows.values()].find((window) => window.document === session.document && window.slot === message.slot);
		switch (message.type) {
			case 'pluginMessages':
				return open?.window.send(message.messages);
			case 'pluginState':
				return void this.writeState(session.document, message);
			case 'pluginStatus':
				this.status.set(message.id, message);
				if (message.ready && open?.hello) session.post({ type: 'pluginPage', slot: open.slot, data: open.hello });
				if (!message.ready) void vscode.window.showWarningMessage(`strdltn: the plugin ${message.id} does not work: ${message.error ?? 'no reason given'}. The song plays without it.`);
		}
	}

	/** Puts `plugin` at the end of the song's chain, or finds it there; its slot. */
	async insert(document: vscode.TextDocument, plugin: InstalledPlugin): Promise<number> {
		const chain = readChain(document.getText());
		const there = chain.find((entry) => entry.id === plugin.id);
		if (there) return there.slot;
		const slot = nextSlot(chain);
		await this.edit(document, setPluginEdits(document.getText(), { slot, name: plugin.name, id: plugin.id }));
		this.sync(document);
		return slot;
	}

	async remove(document: vscode.TextDocument, { slot, id }: ChainPlugin): Promise<void> {
		if (this.windows.get(id)?.document === document) this.windows.get(id)?.window.close();
		this.windows.delete(id);
		await this.edit(document, removePluginEdits(document.getText(), slot));
		this.sync(document);
	}

	/** Opens the plugin's window for a song that has it, without bringing it to the front. */
	async open(document: vscode.TextDocument, plugin: InstalledPlugin, slot: number): Promise<PluginWindow> {
		const known = this.windows.get(plugin.id);
		if (known?.document === document && known.slot === slot && known.window.plugin.file === plugin.file) return known.window;
		known?.window.close();
		const events = {
			message: (data: Uint8Array) => {
				const open = this.windows.get(plugin.id);
				if (!open) return;
				open.hello ??= data;
				this.engineOf(open.document)?.post({ type: 'pluginPage', slot: open.slot, data });
			},
			closed: () => {
				const open = this.windows.get(plugin.id);
				if (open?.window !== window) return;
				this.windows.delete(plugin.id);
				this.sync(open.document);
			},
		};
		const window: PluginWindow = await this.deps.windows.open(plugin, events);
		this.windows.set(plugin.id, { window, document, slot });
		this.sync(document);
		return window;
	}

	private sessionsOf(document: vscode.TextDocument): Session[] {
		return [...this.deps.sessions.all].filter((session) => session.document === document && session.ready);
	}

	private engineOf(document: vscode.TextDocument): Session | undefined {
		return this.sessionsOf(document).sort((a, b) => Number(b.started) - Number(a.started) || b.lastActiveAt - a.lastActiveAt)[0];
	}

	private syncSoon(document: vscode.TextDocument): void {
		clearTimeout(this.timers.get(document));
		this.timers.set(
			document,
			setTimeout(() => {
				this.timers.delete(document);
				this.sync(document);
			}, EDIT_MS),
		);
	}

	private sync(document: vscode.TextDocument): void {
		for (const session of this.sessionsOf(document)) {
			const message = this.messageFor(session);
			const text = JSON.stringify(message);
			if (text === (this.sent.get(session) ?? JSON.stringify(EMPTY))) continue;
			this.sent.set(session, text);
			session.post(message);
		}
		this.tellMissing(document);
	}

	private tellMissing(document: vscode.TextDocument): void {
		for (const { id, name } of readChain(document.getText())) {
			const key = `${document.uri.toString()} ${id}`;
			if (this.deps.library.find(id) || this.told.has(key)) continue;
			this.told.add(key);
			this.deps.output.appendLine(`plugins: ${name} (${id}) is on the master of ${document.uri.path.split('/').pop()} and is not installed`);
			const add = 'Add a Plugin...';
			void vscode.window.showInformationMessage(`strdltn: this song has the master plugin "${name}" (${id}), which is not installed here. The song plays without it.`, add).then((choice) => {
				if (choice === add) void vscode.commands.executeCommand('strdltn.plugins.add');
			});
		}
	}

	private async writeState(document: vscode.TextDocument, { slot, id, state }: Extract<FromPlugins, { type: 'pluginState' }>): Promise<void> {
		const entry = readChain(document.getText()).find((plugin) => plugin.slot === slot && plugin.id === id);
		if (!entry) return;
		const { state: _old, ...rest } = entry;
		await this.edit(document, setPluginEdits(document.getText(), { ...rest, ...(state ? { state } : {}) }));
	}

	private async edit(document: vscode.TextDocument, edits: TextEdit[]): Promise<void> {
		if (!edits.length) return;
		const edit = new vscode.WorkspaceEdit();
		for (const { from, to, insert } of edits) edit.replace(document.uri, new vscode.Range(document.positionAt(from), document.positionAt(to)), insert);
		if (!(await vscode.workspace.applyEdit(edit))) this.deps.output.appendLine('plugins: the song did not take the edit');
	}
}
