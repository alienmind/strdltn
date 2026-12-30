// The engine page of this window (`strdltn.experimental.engineHost` = `browser`): its server on 127.0.0.1, its tab in VS Code's
// integrated browser, and the workspace files it loads. src/extension/remoteEngine.ts decides what it plays.
//
// Each window has its own server, port and token, so two windows never drive one page. The port and the token are kept
// in the workspace's state: after a window reload VS Code restores the browser tab at its old address, and the page
// finds the new server there and goes on (its event stream retries every second).
import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import { type EngineCommandBody, type EngineSounds, type PageQuestion, type PageReport, type PlayResult, readPlayResult } from '../shared/engineControl';
import { BROWSER_OPEN_COMMAND, ENGINE_PAGE_TITLE, engineHost, type EngineHostSetting, fileAddress, noBrowserNotice, pageQuery, relativeBelow } from '../shared/enginePage';
import type { ToPage } from '../shared/engineRelay';
import { LATENCY_SETTING, latencyOf, latencyParam } from '../shared/latency';
import { externalEngine } from '../shared/remoteEngine';
import type { StageCodeView } from '../shared/stageCode';
import { EngineServer } from './engineServer';
import type { FirmwareCache } from './firmware';
import type { FirmwareStore } from './firmwareStore';
import { pluginsFolder } from './plugins/library';
import { type PageAddresses, PageResources } from './pageResources';
import type { PackCache } from './packs';

export const ENGINE_HOST_SETTING = 'strdltn.experimental.engineHost';
const STATE_KEY = 'strdltn.engine.server';
/** How long a new page may take to load its default sounds before the first play goes ahead anyway. */
const BOOT_MS = 30_000;
/** A page that reloads connects again within this; a page gone for longer stops the song. */
const LOST_GRACE_MS = 2500;

export interface EnginePageDeps {
	context: vscode.ExtensionContext;
	output: vscode.OutputChannel;
	packs: PackCache;
	firmwareCache: FirmwareCache;
	firmwareStore: FirmwareStore;
	/** fm1-emu's `fm1_web.wasm` for the `fm1` instrument, downloaded on demand into global storage. */
	emuWasm(): Promise<vscode.Uri | undefined>;
}

/** The name the page loads fm1-emu's wasm by, as `extra/<name>`. */
const EMU_WASM = 'fm1_web.wasm';
/** An installed master plugin, named by its hash (src/extension/plugins/library.ts). */
const PLUGIN_FILE = /^[0-9a-f]{64}\.wasm$/;

export class EnginePage implements vscode.Disposable {
	private server: EngineServer | undefined;
	private starting: Promise<EngineServer> | undefined;
	private opening: Promise<boolean> | undefined;
	private hasBrowser = true;
	/** The browser's command ran in this window and no page came: the window uses the webviews from then on. */
	private failed: string | undefined;
	private saidWhy: string | undefined;
	/** The notification that the browser cannot be used is shown once per window. */
	private noticeShown = false;
	private lostTimer: ReturnType<typeof setTimeout> | undefined;
	/** The song whose sounds the page has, and those sounds as sent. */
	private document: vscode.TextDocument | undefined;
	private soundsSent = '';
	/** Files the page was given that are outside every workspace folder, the first few. */
	private readonly unmapped: string[] = [];
	/** fm1-emu's wasm on disk, once the page asked for it. */
	private emuWasmPath: string | undefined;
	private readonly external = externalEngine(process.env);
	private readonly lostListeners = new Set<() => void>();
	private readonly reported = new vscode.EventEmitter<PageReport>();
	/** Every report of the page: its answers, its state, its clock. */
	readonly onReport = this.reported.event;
	private readonly changed = new vscode.EventEmitter<EngineHostSetting>();
	readonly onDidChangeHost = this.changed.event;
	private readonly connectedEmitter = new vscode.EventEmitter<void>();
	/** A page connected: it knows nothing of what the host showed the one before. */
	readonly onConnected = this.connectedEmitter.event;

	/** The look for the browser's command, which a first play waits for. */
	private readonly checked: Promise<void>;

	constructor(private readonly deps: EnginePageDeps) {
		this.checked = this.checkBrowser();
		if (this.browser) void this.ensureServer();
	}

	/** True when the songs sound in the engine page; their webviews are then silent. */
	get browser(): boolean {
		if (this.external) return true;
		const choice = engineHost({
			setting: vscode.workspace.getConfiguration().get(ENGINE_HOST_SETTING),
			hasBrowser: this.hasBrowser,
			web: vscode.env.uiKind === vscode.UIKind.Web,
			remote: !!vscode.env.remoteName,
			...(this.failed ? { failed: this.failed } : {}),
		});
		if (choice.why && choice.why !== this.saidWhy) this.deps.output.appendLine(`engine: the songs play in their webviews: ${choice.why}`);
		this.saidWhy = choice.why;
		if (choice.reason && !this.noticeShown) {
			this.noticeShown = true;
			void showNoBrowser(noBrowserNotice(choice.reason, vscode.version, vscode.env.appName, this.failed));
		}
		return choice.host === 'browser';
	}

	/**
	 * The setting changed (`byUser`: in the settings, which also tries the browser again after it failed to open), or
	 * what this window can do: the host follows, a playing page stops when the songs go back to their webviews.
	 */
	settingChanged(byUser = false): void {
		if (byUser && this.failed) {
			this.failed = undefined;
			this.noticeShown = false;
		}
		const browser = this.browser;
		if (browser) void this.ensureServer();
		else void this.stop();
		this.changed.fire(browser ? 'browser' : 'webview');
	}

	/** Called when the page went away for good (its tab closed) while it was connected. */
	onLost(listener: () => void): vscode.Disposable {
		this.lostListeners.add(listener);
		return new vscode.Disposable(() => this.lostListeners.delete(listener));
	}

	get connected(): boolean {
		return !!this.server?.channel.connected;
	}

	/**
	 * Plays `document` in the page, or renders it, opening the page first if it is not open. `refocus` gives the song
	 * back its place.
	 */
	async play(command: Extract<EngineCommandBody, { type: 'play' | 'render' }>, document: vscode.TextDocument, refocus: () => Thenable<unknown>): Promise<PlayResult> {
		await this.checked;
		if (!this.browser) throw new Error('the songs play in their webviews in this window');
		const server = await this.ensureServer();
		if (!(await this.ensureOpen(server, refocus))) this.deps.output.appendLine('engine page: not booted in time, playing anyway');
		await this.sendSounds(server, document);
		const result = readPlayResult(await (command.type === 'play' ? server.play(command.code, command.at) : server.send(command, 60_000)));
		if (!result.ok) this.deps.output.appendLine(`engine page: ${command.type}: ${result.error ?? 'failed'}`);
		return result;
	}

	/** A command for a page that is open; its answer, undefined without a page. */
	command(command: EngineCommandBody): Promise<unknown> {
		return this.connected && this.server ? this.server.send(command) : Promise.resolve(undefined);
	}

	async stop(): Promise<void> {
		if (this.connected) await this.server?.stop();
	}

	/** A message of the song's webview for the page (src/shared/engineRelay.ts); its answer, undefined without a page. */
	relay(message: ToPage): Promise<unknown> {
		return this.connected && this.server ? this.server.send({ type: 'relay', message }) : Promise.resolve(undefined);
	}

	/** What "Code on stage" shows (src/extension/stageCode.ts). */
	sendCode(view: StageCodeView): void {
		if (this.connected) void this.server?.send({ type: 'code', view }, 3000);
	}

	/** `strdltn: Measure audio` of the song that plays in the page: the probe's answer, as the webview gives it. */
	measure(bars: number): Promise<unknown> {
		return this.server ? this.server.measure(bars) : Promise.resolve(undefined);
	}

	/** For the integration test: the server's address (without the token), whether a page is connected, its last state. */
	status(): { port: number; connected: boolean; state: unknown; stateAge: number | undefined; sounds: unknown; files: unknown } {
		const channel = this.server?.channel;
		const sent = this.soundsSent ? (JSON.parse(this.soundsSent) as EngineSounds) : undefined;
		const sounds = sent && { samples: Object.keys(sent.samples), packs: sent.packs.map((pack) => ({ source: pack.source, cached: pack.cached?.base })) };
		return { port: this.server?.port ?? 0, connected: !!channel?.connected, state: channel?.lastState, stateAge: channel?.lastStateAt ? Date.now() - channel.lastStateAt : undefined, sounds, files: { ...this.server?.files, unmapped: this.unmapped } };
	}

	/** The page's state now, asked of it; undefined without a page. */
	state(): Promise<unknown> {
		return this.server ? this.server.send({ type: 'state' }, 3000) : Promise.resolve(undefined);
	}

	/** For the integration test: one round trip host -> page -> host, ms; undefined without a page. */
	async ping(): Promise<number | undefined> {
		const started = performance.now();
		const answer = await this.server?.send({ type: 'ping' }, 3000);
		return answer === undefined ? undefined : performance.now() - started;
	}

	dispose(): void {
		clearTimeout(this.lostTimer);
		this.changed.dispose();
		this.reported.dispose();
		this.connectedEmitter.dispose();
		void this.server?.stop();
		void this.server?.close();
	}

	private async checkBrowser(): Promise<void> {
		const commands = await vscode.commands.getCommands(false);
		const has = commands.includes(BROWSER_OPEN_COMMAND);
		if (has === this.hasBrowser) return;
		this.hasBrowser = has;
		this.settingChanged();
	}

	private ensureServer(): Promise<EngineServer> {
		this.starting ??= this.startServer().catch((error: unknown) => {
			this.starting = undefined;
			throw error;
		});
		return this.starting;
	}

	private async startServer(): Promise<EngineServer> {
		const { context, output } = this.deps;
		const kept = context.workspaceState.get<{ port?: unknown; token?: unknown }>(STATE_KEY);
		const keptPort = typeof kept?.port === 'number' ? kept.port : 0;
		const token = this.external?.token ?? (typeof kept?.token === 'string' && kept.token.length >= 32 ? kept.token : randomBytes(24).toString('base64url'));
		const server = new EngineServer({
			port: this.external?.port ?? keptPort,
			token,
			pageDir: vscode.Uri.joinPath(context.extensionUri, 'dist').fsPath,
			roots: () => this.roots(),
			ask: (question) => this.answer(question),
			extra: (name) => (name === EMU_WASM ? this.emuWasmPath : PLUGIN_FILE.test(name) ? vscode.Uri.joinPath(pluginsFolder(context), name).fsPath : undefined),
			log: (line) => output.appendLine(`engine server: ${line}`),
		});
		await server.listen();
		if (!this.external) await context.workspaceState.update(STATE_KEY, { port: server.port, token });
		// A tab restored at an address this window could not take again is a dead page.
		if (keptPort && server.port !== keptPort) await closeEngineTabs();
		server.channel.onConnection((connected) => this.connectionChanged(connected));
		server.channel.onReport((report) => this.reported.fire(report));
		output.appendLine(`engine page: served on 127.0.0.1:${server.port}`);
		this.server = server;
		return server;
	}

	/** Opens the page in the integrated browser when no page is connected, and waits for its sounds. */
	private ensureOpen(server: EngineServer, refocus: () => Thenable<unknown>): Promise<boolean> {
		if (server.channel.connected || this.external) return server.channel.waitForBoot(BOOT_MS);
		this.opening ??= this.open(server, refocus).finally(() => (this.opening = undefined));
		return this.opening;
	}

	/**
	 * In the editor group in front, which is the song's when Play came from it, then the song in front again: the page
	 * stays as a tab behind the song, where it plays on hidden (measured). `openToSide` would split the editor area
	 * and lock the new group. The command has no option to open without focus, so the song takes it back.
	 */
	private async open(server: EngineServer, refocus: () => Thenable<unknown>): Promise<boolean> {
		this.deps.output.appendLine('engine page: opening in the integrated browser');
		try {
			await vscode.commands.executeCommand(BROWSER_OPEN_COMMAND, server.url + pageQuery(process.env.STRDLTN_ENGINE_QUERY, latencyParam(latencyOf(vscode.workspace.getConfiguration().get(LATENCY_SETTING)))));
		} catch (error) {
			return this.openFailed(`the command failed: ${(error as Error)?.message ?? String(error)}`);
		}
		// A preview tab would be replaced by the next file opened with a single click, and the page would close.
		await vscode.commands.executeCommand('workbench.action.keepEditor');
		await refocus();
		const booted = await server.channel.waitForBoot(BOOT_MS);
		// The command is there but no page came (a build with the browser turned off, a page that cannot reach 127.0.0.1).
		if (!server.channel.connected) return this.openFailed(`no page connected in ${BOOT_MS / 1000} s`);
		return booted;
	}

	/** The browser cannot be used in this window after all: the songs go back to their webviews, with the notification. */
	private openFailed(why: string): never {
		this.deps.output.appendLine(`engine page: ${why}`);
		this.failed = why;
		this.settingChanged();
		throw new Error(`the integrated browser did not open the engine page (${why})`);
	}

	private connectionChanged(connected: boolean): void {
		clearTimeout(this.lostTimer);
		if (connected) return this.connectedEmitter.fire();
		this.lostTimer = setTimeout(() => {
			if (this.connected) return;
			this.document = undefined;
			this.soundsSent = '';
			for (const listener of this.lostListeners) listener();
		}, LOST_GRACE_MS);
	}

	/** A question of the page (src/shared/engineControl.ts, `PageQuestion`). */
	private async answer(question: PageQuestion): Promise<unknown> {
		switch (question.type) {
			case 'cacheFiles':
				return { base: await this.cachedFolder(question.base, question.files) };
			case 'emuWasm': {
				const file = await this.deps.emuWasm();
				this.emuWasmPath = file?.fsPath;
				return { url: file ? `extra/${EMU_WASM}` : undefined };
			}
			case 'firmwareStore': {
				const document = this.document;
				return { files: document ? await this.deps.firmwareStore.read(document.uri, question.firmware) : {} };
			}
		}
	}

	/** The song's samples folder, its packs and its firmwares, sent again when they differ from what the page has. */
	private async sendSounds(server: EngineServer, document: vscode.TextDocument): Promise<void> {
		const resources = new PageResources({ document, addresses: this.addresses(server), packs: this.deps.packs, firmwareCache: this.deps.firmwareCache, post: () => undefined, ready: () => true });
		const sounds: EngineSounds = { samples: await resources.samples(), packs: await resources.packInfos(), firmware: await resources.firmware(), firmwareCache: await resources.firmwareCacheMap() };
		const text = JSON.stringify(sounds);
		if (document === this.document && text === this.soundsSent) return;
		await server.send({ type: 'sounds', ...sounds }, 60_000);
		this.document = document;
		this.soundsSent = text;
	}

	/** Workspace files as the page loads them: `files/<folder index>/<path>` of the server. */
	private addresses(server: EngineServer): PageAddresses {
		return {
			asWebviewUri: (uri: vscode.Uri) => {
				const roots = this.roots();
				for (const [index, root] of roots.entries()) {
					const segments = uri.scheme === 'file' ? relativeBelow(vscode.Uri.file(root).path, uri.path) : undefined;
					if (segments) return vscode.Uri.parse(fileAddress(server.url, index, segments));
				}
				// Outside the workspace folders: the page cannot load it. Kept for the test and a bug report.
				if (this.unmapped.length < 5) this.unmapped.push(`${uri.toString()} (roots: ${roots.join(', ')})`);
				return uri;
			},
		};
	}

	private roots(): string[] {
		return (vscode.workspace.workspaceFolders ?? []).filter((folder) => folder.uri.scheme === 'file').map((folder) => folder.uri.fsPath);
	}

	/** The page's `samples(map, 'https://...')`: the cached folder's address when the host has every file. */
	private async cachedFolder(base: string, files: string[]): Promise<string | undefined> {
		const folder = this.document && vscode.workspace.getWorkspaceFolder(this.document.uri)?.uri;
		const server = this.server;
		if (!folder || !server) return undefined;
		const cached = await this.deps.packs.files(base, files, folder);
		return cached && `${this.addresses(server).asWebviewUri(cached).toString()}/`;
	}
}

/** Not modal: a song still plays, in its editor. */
async function showNoBrowser(text: string): Promise<void> {
	const open = 'Open Settings';
	if ((await vscode.window.showInformationMessage(text, open)) === open) await vscode.commands.executeCommand('workbench.action.openSettings', ENGINE_HOST_SETTING);
}

/** The engine pages of this window, found by their tab's label: the browser tab has no input type of its own. */
export function engineTabs(): vscode.Tab[] {
	return vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => tab.label === ENGINE_PAGE_TITLE && tab.input === undefined);
}

async function closeEngineTabs(): Promise<void> {
	const tabs = engineTabs();
	if (tabs.length) await vscode.window.tabGroups.close(tabs, true);
}
