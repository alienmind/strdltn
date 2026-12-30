// The master plugins of the song that sounds in this page (its webview, or the engine page): loads the chain the host
// sends, puts it on the master (masterTap.ts), and carries the messages between a plugin and its page, which is a
// window of the extension host's or of a browser.
import type { ClapTransport } from '../../shared/clap/clapHost';
import { type FromPlugins, type PluginLoad, readToPlugins, type ToPlugins } from '../../shared/plugins';
import { setMasterInserts } from '../masterTap';
import { ClapNode } from './clapNode';

export interface SongPluginsDeps {
	context(): AudioContext;
	post(message: FromPlugins): void;
	/** Where the song is. */
	transport(): ClapTransport;
	/** The first window opened: the AudioContext has to run, also with the song stopped. */
	wake(): void;
	log(level: 'info' | 'warn', message: string): void;
	/** This page makes the song's sound. A silent page loads no plugin. */
	here(): boolean;
	/** How long messages for a plugin's page are gathered, ms; 0 sends each at once. */
	batchMs: number;
}

interface Loaded {
	load: PluginLoad;
	plugin?: ClapNode;
	failed?: boolean;
	out: Uint8Array[];
}

const sameFile = (a: PluginLoad, b: PluginLoad): boolean => a.slot === b.slot && a.id === b.id && a.url === b.url;

export class SongPlugins {
	private chain: Loaded[] = [];
	private open: number[] = [];
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly deps: SongPluginsDeps) {}

	/** A window of a plugin is open: the audio must not rest, or its Rec would wait for a Play. */
	get awake(): boolean {
		return this.open.length > 0 && this.chain.length > 0;
	}

	/** True when `value` was a message for the plugins. */
	message(value: unknown): boolean {
		const message = readToPlugins(value);
		if (!message) return false;
		if (this.deps.here()) this.handle(message);
		else if (message.type === 'plugins') this.setChain([], []);
		return true;
	}

	handle(message: ToPlugins): void {
		if (message.type === 'plugins') return this.setChain(message.chain, message.open);
		const target = this.chain.find((entry) => entry.load.slot === message.slot);
		// A plugin that still loads misses it: the host says the page's hello again once the plugin is ready.
		target?.plugin?.post({ type: 'page', data: message.data });
	}

	private setChain(chain: PluginLoad[], open: number[]): void {
		const wasAwake = this.awake;
		const before = this.chain;
		this.chain = chain.map((load) => {
			const kept = before.find((entry) => sameFile(entry.load, load));
			if (!kept) return this.start({ load, out: [] });
			kept.load = load;
			this.configure(kept);
			return kept;
		});
		this.open = open;
		this.connect();
		for (const entry of before) if (!this.chain.includes(entry)) entry.plugin?.close();
		if (this.awake && !wasAwake) this.deps.wake();
	}

	private start(entry: Loaded): Loaded {
		void this.load(entry).catch((error: unknown) => this.broken(entry, error instanceof Error ? error.message : String(error)));
		return entry;
	}

	private async load(entry: Loaded): Promise<void> {
		const { slot, id, url } = entry.load;
		const plugin = await ClapNode.open(this.deps.context(), url, {
			page: (data) => this.toPage(entry, data),
			state: (state) => this.deps.post({ type: 'pluginState', slot, id, ...(state ? { state } : {}) }),
			broken: (error) => this.broken(entry, error),
			log: (text) => this.deps.log('info', `plugin ${id}: ${text}`),
		});
		// Taken out of the song while it loaded.
		if (!this.chain.includes(entry)) return plugin.close();
		entry.plugin = plugin;
		this.configure(entry);
		plugin.setTransport(this.deps.transport());
		this.connect();
		this.deps.log('info', `plugin ${id}: on the master`);
		this.deps.post({ type: 'pluginStatus', slot, id, ready: true });
	}

	private configure({ plugin, load }: Loaded): void {
		plugin?.setState(load.state);
		plugin?.post({ type: 'off', off: !!load.off });
	}

	private broken(entry: Loaded, error: string): void {
		if (entry.failed) return;
		entry.failed = true;
		this.deps.log('warn', `plugin ${entry.load.id}: ${error}`);
		this.deps.post({ type: 'pluginStatus', slot: entry.load.slot, id: entry.load.id, ready: false, error });
	}

	private connect(): void {
		setMasterInserts(this.chain.flatMap((entry) => entry.plugin?.node ?? []));
	}

	private toPage(entry: Loaded, data: Uint8Array): void {
		const { slot } = entry.load;
		if (!this.open.includes(slot)) return;
		if (!this.deps.batchMs) return this.deps.post({ type: 'pluginMessages', slot, messages: [data] });
		entry.out.push(data);
		this.timer ??= setTimeout(() => this.flush(), this.deps.batchMs);
	}

	private flush(): void {
		this.timer = undefined;
		for (const { load, out } of this.chain) if (out.length) this.deps.post({ type: 'pluginMessages', slot: load.slot, messages: out.splice(0) });
	}

	/** The song started, stopped, was evaluated or is being recorded. */
	transportChanged(): void {
		if (!this.chain.length) return;
		const transport = this.deps.transport();
		for (const { plugin } of this.chain) plugin?.setTransport(transport);
	}
}

/** The transport of a plugin from the song's scheduler: a cycle is a bar of four beats. A render is not a performance. */
export function clapTransport(scheduler: { started: boolean; cps: number; now(): number } | undefined, recording: boolean, rendering: boolean): ClapTransport {
	const cps = Number(scheduler?.cps ?? 0.5) || 0.5;
	const playing = !!scheduler?.started && !rendering;
	return { playing, recording, seconds: playing ? Math.max(0, Number(scheduler?.now() ?? 0)) / cps : 0, tempo: cps * 240 };
}
