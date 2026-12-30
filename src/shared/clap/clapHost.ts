// A small host for one CLAP plugin compiled to wasm32 (WebCLAP): it runs in an AudioWorklet, where it makes the sound,
// and in Node, where the extension reads what a file holds. Everything is on one thread, so CLAP's [main-thread] and
// [audio-thread] calls only have to keep their order. No TextDecoder and no performance here: AudioWorkletGlobalScope
// has neither. Only erasable TypeScript: the unit test runs this file in Node as it is.
import { LAYOUT as L } from './layout.ts';
import { type HostFunction, I32 as I, I64 as J, wasmFunctions } from './trampoline.ts';

const MAX_EVENTS = 128;
/** Changes a plugin reports between two reads; more than this is a plugin that floods, and the rest is dropped. */
const MAX_CHANGED = 1000;
const WEBVIEW = 'clap.webview/3';
/** WASI's "function not implemented". */
const ENOSYS = 52;

export interface ClapDescriptor {
	id: string;
	name: string;
	vendor: string;
	version: string;
	features: string[];
}

export interface ClapTransport {
	playing: boolean;
	recording: boolean;
	seconds: number;
	tempo: number;
}

export interface ClapHooks {
	/** A message of the plugin for its page; false when nobody takes it. */
	send?: (message: ArrayBuffer) => boolean;
	log?: (text: string) => void;
}

export interface ParamChange {
	id: number;
	value: number;
}

type Native = (...args: (number | bigint)[]) => number;
interface PluginExports {
	memory: WebAssembly.Memory;
	__indirect_function_table: WebAssembly.Table;
	clap_entry: WebAssembly.Global;
	malloc(size: number): number;
	free?(pointer: number): void;
	_initialize?(): void;
}

function pluginExports(module: WebAssembly.Module, imports: WebAssembly.Imports): PluginExports {
	const exports = new WebAssembly.Instance(module, imports).exports;
	const { memory, __indirect_function_table: table, clap_entry: entry, malloc } = exports;
	if (!(memory instanceof WebAssembly.Memory) || !(table instanceof WebAssembly.Table) || !(entry instanceof WebAssembly.Global) || typeof malloc !== 'function') throw new Error('not a CLAP plugin: it lacks clap_entry, malloc, its memory or its function table');
	return exports as unknown as PluginExports;
}

export class ClapHost {
	readonly descriptor: ClapDescriptor;
	/** Changes of parameters the plugin reported since they were last taken. */
	readonly changed: ParamChange[] = [];
	private readonly hooks: ClapHooks;
	private readonly x: PluginExports;
	private readonly extensions: Record<string, number>;
	private readonly ext: { params: number; state: number; webview: number };
	private readonly events: number;
	private readonly inEvents: number;
	private readonly outEvents: number;
	private readonly inStream: number;
	private readonly outStream: number;
	private readonly plugin: number;
	private readonly pending: ParamChange[] = [];
	private wantsCallback = false;
	private wantsFlush = false;
	private eventCount = 0;
	private written: Uint8Array[] = [];
	private toRead = new Uint8Array(0);
	private channels = 2;
	private input: number[] = [];
	private output: number[] = [];
	private transport = 0;
	private block = 0;
	private steady = 0n;

	constructor(module: WebAssembly.Module, hooks: ClapHooks = {}) {
		this.hooks = hooks;
		this.x = pluginExports(module, this.wasi(module));
		this.x._initialize?.();
		const at = this.addFunctions(this.hostFunctions());
		this.extensions = {
			[WEBVIEW]: this.struct(at('send')),
			'clap.params': this.struct(at('two'), at('three'), at('flush')),
			'clap.latency': this.struct(at('request')),
			'clap.state': this.struct(at('request')),
		};
		this.outStream = this.struct(0, at('write'));
		this.inStream = this.struct(0, at('read'));
		this.inEvents = this.struct(0, at('size'), at('get'));
		this.outEvents = this.struct(0, at('push'));
		this.events = this.alloc(MAX_EVENTS * L.paramEvent.size);
		const made = this.create(this.hostStruct(at));
		this.descriptor = made.descriptor;
		this.plugin = made.plugin;
		if (!this.plugin || !this.do('init')) throw new Error('the plugin did not start');
		const extension = (name: string) => this.do('extension', this.string(name));
		this.ext = { params: extension('clap.params'), state: extension('clap.state'), webview: extension(WEBVIEW) };
	}

	private hostFunctions(): Record<string, HostFunction> {
		const nothing = () => undefined;
		return {
			extension: { takes: [I, I], gives: [I], run: (_host: number, id: number) => this.extensions[this.text(id)] ?? 0 },
			request: { takes: [I], gives: [], run: nothing },
			callback: { takes: [I], gives: [], run: () => void (this.wantsCallback = true) },
			flush: { takes: [I], gives: [], run: () => void (this.wantsFlush = true) },
			two: { takes: [I, I], gives: [], run: nothing },
			three: { takes: [I, I, I], gives: [], run: nothing },
			send: { takes: [I, I, I], gives: [I], run: (_host: number, p: number, n: number) => Number(this.hooks.send?.(this.x.memory.buffer.slice(p, p + n) as ArrayBuffer) ?? false) },
			size: { takes: [I], gives: [I], run: () => this.eventCount },
			get: { takes: [I, I], gives: [I], run: (_list: number, i: number) => (i < this.eventCount ? this.events + i * L.paramEvent.size : 0) },
			push: { takes: [I, I], gives: [I], run: (_list: number, event: number) => this.pushed(event) },
			write: { takes: [I, I, J], gives: [J], run: (_stream: number, p: number, n: bigint) => this.wrote(p, n) },
			read: { takes: [I, I, J], gives: [J], run: (_stream: number, p: number, n: bigint) => this.read(p, n) },
		};
	}

	/** Puts the host's functions in the plugin's table; the answer gives the index of each by its name. */
	private addFunctions(functions: Record<string, HostFunction>): (name: string) => number {
		const table = this.x.__indirect_function_table;
		const made = wasmFunctions(functions);
		const names = Object.keys(functions);
		const first = table.grow(names.length);
		names.forEach((name, i) => table.set(first + i, made[name]));
		return (name) => first + names.indexOf(name);
	}

	private hostStruct(at: (name: string) => number): number {
		const host = this.alloc(L.host.size);
		const name = this.string('strdltn');
		const fields = { name, vendor: name, url: this.string(''), version: this.string('1'), extension: at('extension'), restart: at('request'), process: at('request'), callback: at('callback') };
		const view = this.view();
		[1, 2, 7].forEach((n, i) => view.setUint32(host + i * 4, n, true));
		for (const [key, value] of Object.entries(fields)) view.setUint32(host + L.host[key as keyof typeof fields], value, true);
		return host;
	}

	/** The first plugin of the file. */
	private create(host: number): { plugin: number; descriptor: ClapDescriptor } {
		const entry = Number(this.x.clap_entry.value);
		if (!this.call(entry, L.entry.init, this.string('/'))) throw new Error('clap_entry.init failed');
		const factory = this.call(entry, L.entry.getFactory, this.string('clap.plugin-factory'));
		if (!factory || this.call(factory, L.factory.count, factory) < 1) throw new Error('no plugin in the file');
		const d = this.call(factory, L.factory.descriptor, factory, 0);
		const word = (p: number) => this.view().getUint32(p, true);
		const read = (at: number) => this.text(word(d + at));
		const features: string[] = [];
		for (let p = word(d + L.descriptor.features); word(p); p += 4) features.push(this.text(word(p)));
		const { id, name, vendor, version } = L.descriptor;
		const descriptor = { id: read(id), name: read(name), vendor: read(vendor), version: read(version), features };
		return { descriptor, plugin: this.call(factory, L.factory.create, factory, host, word(d + id)) };
	}

	// ---- memory. The buffer changes when the memory grows: never keep a view.
	private view(): DataView {
		return new DataView(this.x.memory.buffer);
	}

	private alloc(size: number): number {
		const p = this.x.malloc(size);
		if (!p) throw new Error('the plugin is out of memory');
		new Uint8Array(this.x.memory.buffer, p, size).fill(0);
		return p;
	}

	private struct(...words: number[]): number {
		const p = this.alloc(words.length * 4);
		words.forEach((word, i) => this.view().setUint32(p + i * 4, word, true));
		return p;
	}

	private text(p: number): string {
		const memory = new Uint8Array(this.x.memory.buffer);
		let out = '';
		for (let i = p; memory[i]; i++) out += String.fromCharCode(memory[i] ?? 0);
		return out;
	}

	private string(value: string): number {
		const p = this.alloc(value.length + 1);
		const memory = new Uint8Array(this.x.memory.buffer);
		for (let i = 0; i < value.length; i++) memory[p + i] = value.charCodeAt(i);
		return p;
	}

	private call(struct: number, offset: number, ...args: (number | bigint)[]): number {
		return (this.x.__indirect_function_table.get(this.view().getUint32(struct + offset, true)) as Native)(...args);
	}

	private do(name: keyof typeof L.plugin, ...args: number[]): number {
		return this.call(this.plugin, L.plugin[name], this.plugin, ...args);
	}

	// ---- main thread
	activate(sampleRate: number, maxFrames = 128, channels = 2): void {
		this.channels = channels;
		const buffers = () => Array.from({ length: channels }, () => this.alloc(maxFrames * 4));
		this.input = buffers();
		this.output = buffers();
		const inputs = this.audioPort(this.input);
		const outputs = this.audioPort(this.output);
		this.transport = this.alloc(L.transport.size);
		const block = this.alloc(L.process.size);
		const view = this.view();
		const fields = { transport: this.transport, inputs, outputs, inputCount: 1, outputCount: 1, inEvents: this.inEvents, outEvents: this.outEvents };
		for (const [key, value] of Object.entries(fields)) view.setUint32(block + L.process[key as keyof typeof fields], value, true);
		view.setUint32(this.transport, L.transport.size, true);
		view.setUint16(this.transport + 10, L.transport.type, true);
		this.block = block;
		if (!this.call(this.plugin, L.plugin.activate, this.plugin, sampleRate, 1, maxFrames) || !this.do('start')) throw new Error('the plugin did not activate');
	}

	private audioPort(channels: number[]): number {
		const port = this.alloc(L.audio.size);
		const list = this.struct(...channels);
		this.view().setUint32(port + L.audio.data32, list, true);
		this.view().setUint32(port + L.audio.channels, channels.length, true);
		return port;
	}

	destroy(): void {
		if (this.block) {
			this.do('stop');
			this.do('deactivate');
		}
		this.do('destroy');
	}

	setParam(id: number, value: number): void {
		this.pending.push({ id, value });
	}

	/** The plugin's state; undefined when it has none to save. */
	saveState(): Uint8Array | undefined {
		if (!this.ext.state) return undefined;
		this.written = [];
		if (!this.call(this.ext.state, L.state.save, this.plugin, this.outStream)) throw new Error('the plugin did not save its state');
		return this.joined();
	}

	loadState(bytes: Uint8Array): boolean {
		if (!this.ext.state) return false;
		this.toRead = new Uint8Array(bytes);
		return Boolean(this.call(this.ext.state, L.state.load, this.plugin, this.inStream));
	}

	/** The plugin's page as bytes of HTML, or undefined when it has none. */
	page(): Uint8Array | undefined {
		if (!this.ext.webview) return undefined;
		const uri = this.alloc(1024);
		const mime = this.alloc(128);
		if (this.call(this.ext.webview, L.webview.uri, this.plugin, uri, 1024) <= 0) return undefined;
		this.written = [];
		return this.call(this.ext.webview, L.webview.resource, this.plugin, uri, mime, 128, this.outStream) ? this.joined() : undefined;
	}

	/** A message of the plugin's page. */
	receive(message: Uint8Array): boolean {
		if (!this.ext.webview) return false;
		const p = this.alloc(message.byteLength || 1);
		new Uint8Array(this.x.memory.buffer).set(message, p);
		const taken = this.call(this.ext.webview, L.webview.receive, this.plugin, p, message.byteLength);
		this.x.free?.(p);
		return Boolean(taken);
	}

	/** What a host does between blocks. */
	idle(): void {
		if (this.wantsFlush && !this.block && this.ext.params) {
			this.wantsFlush = false;
			this.fillEvents();
			this.call(this.ext.params, L.params.flush, this.plugin, this.inEvents, this.outEvents);
		}
		if (this.wantsCallback) {
			this.wantsCallback = false;
			this.do('onMainThread');
		}
	}

	// ---- audio thread
	/** One block: a Float32Array per channel, at most `maxFrames` long. False when the plugin reports an error. */
	process(input: readonly Float32Array[], output: readonly Float32Array[], transport: ClapTransport): boolean {
		const frames = output[0]?.length ?? 0;
		this.input.forEach((p, channel) => {
			const to = new Float32Array(this.x.memory.buffer, p, frames);
			const from = input[channel] ?? input[0];
			if (from) to.set(from);
			else to.fill(0);
		});
		this.fillEvents();
		this.writeBlock(frames, transport);
		const status = this.do('process', this.block);
		this.steady += BigInt(frames);
		this.wantsFlush = false;
		output.forEach((to, channel) => to.set(new Float32Array(this.x.memory.buffer, this.output[Math.min(channel, this.channels - 1)], frames)));
		return status !== 0;
	}

	private writeBlock(frames: number, transport: ClapTransport): void {
		const view = this.view();
		view.setBigInt64(this.block + L.process.steady, this.steady, true);
		view.setUint32(this.block + L.process.frames, frames, true);
		const { flags, seconds, tempo } = L.transport;
		// CLAP's flags: 1 has a tempo, 4 has the time in seconds, 16 plays, 32 records.
		view.setUint32(this.transport + flags, 1 | 4 | (transport.playing ? 16 : 0) | (transport.recording ? 32 : 0), true);
		view.setBigInt64(this.transport + seconds, BigInt(Math.round(transport.seconds * 2 ** 31)), true);
		view.setFloat64(this.transport + tempo, transport.tempo, true);
	}

	private fillEvents(): void {
		const events = this.pending.splice(0, MAX_EVENTS);
		const view = this.view();
		const o = L.paramEvent;
		this.eventCount = events.length;
		events.forEach(({ id, value }, i) => {
			const e = this.events + i * o.size;
			view.setUint32(e, o.size, true);
			view.setUint32(e + 4, 0, true);
			view.setUint32(e + 8, o.type << 16, true);
			view.setUint32(e + 12, 0, true);
			view.setUint32(e + o.id, id, true);
			view.setUint32(e + 20, 0, true);
			view.setInt32(e + o.note, -1, true);
			view.setInt32(e + o.port, -1, true);
			view.setInt16(e + o.key, -1, true);
			view.setFloat64(e + o.value, value, true);
		});
	}

	private pushed(event: number): number {
		const view = this.view();
		const o = L.paramEvent;
		if (view.getUint16(event + 10, true) === o.type && this.changed.length < MAX_CHANGED) this.changed.push({ id: view.getUint32(event + o.id, true), value: view.getFloat64(event + o.value, true) });
		return 1;
	}

	private wrote(p: number, n: bigint): bigint {
		this.written.push(new Uint8Array(this.x.memory.buffer.slice(p, p + Number(n))));
		return n;
	}

	private read(p: number, n: bigint): bigint {
		const part = this.toRead.subarray(0, Number(n));
		this.toRead = this.toRead.subarray(part.length);
		new Uint8Array(this.x.memory.buffer).set(part, p);
		return BigInt(part.length);
	}

	private joined(): Uint8Array {
		const out = new Uint8Array(this.written.reduce((sum, part) => sum + part.length, 0));
		let at = 0;
		for (const part of this.written) {
			out.set(part, at);
			at += part.length;
		}
		this.written = [];
		return out;
	}

	/** The plugin has no files, clock or network. What its C library asks for gets an empty answer. */
	private wasi(module: WebAssembly.Module): WebAssembly.Imports {
		const own: Record<string, (...args: number[]) => number> = {
			fd_write: (_fd, iovs = 0, count = 0, out = 0) => this.printed(iovs, count, out),
			environ_sizes_get: (count = 0, size = 0) => {
				this.view().setUint32(count, 0, true);
				this.view().setUint32(size, 0, true);
				return 0;
			},
			environ_get: () => 0,
			proc_exit: (code) => {
				throw new Error(`the plugin stopped with code ${code}`);
			},
		};
		const functions: WebAssembly.ModuleImports = {};
		for (const { module: from, name, kind } of WebAssembly.Module.imports(module)) {
			if (kind === 'memory') throw new Error('the plugin needs shared memory (threads), which this host does not have');
			if (kind !== 'function' || from !== 'wasi_snapshot_preview1') throw new Error(`the plugin needs ${from}.${name}, which this host does not have`);
			functions[name] = own[name] ?? (() => ENOSYS);
		}
		return { wasi_snapshot_preview1: functions };
	}

	private printed(iovs: number, count: number, out: number): number {
		const view = this.view();
		let total = 0;
		let text = '';
		for (let i = 0; i < count; i++) {
			const p = view.getUint32(iovs + i * 8, true);
			const length = view.getUint32(iovs + i * 8 + 4, true);
			for (const byte of new Uint8Array(this.x.memory.buffer, p, length)) text += String.fromCharCode(byte);
			total += length;
		}
		view.setUint32(out, total, true);
		this.hooks.log?.(text);
		return 0;
	}
}
