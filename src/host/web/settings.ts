// The settings and what the extension remembers, kept in the browser. The defaults are the ones of package.json.
import { EventEmitter } from './basics';
import { post } from './shell';
import { opened } from './store';

const SETTINGS = 'settings';
/** What VS Code itself would answer, and where a web page differs from it. */
const HERE: Record<string, unknown> = {
	'editor.fontFamily': "ui-monospace, 'Cascadia Code', Consolas, Menlo, monospace",
	'editor.fontSize': 14,
	// The copies would sit in the browser's storage without an address the engine can load a whole folder from. The
	// browser's own cache keeps the samples.
	'strdltn.remoteSamples.cache': false,
};

export interface ConfigurationEvent {
	affectsConfiguration(section: string): boolean;
}

export class Settings {
	private defaults: Record<string, unknown> = {};
	private user: Record<string, unknown> = {};
	private readonly changed = new EventEmitter<ConfigurationEvent>();
	readonly onDidChange = this.changed.event;

	open(defaults: Record<string, unknown>, user: Record<string, unknown>): void {
		this.defaults = { ...defaults, ...HERE };
		this.user = user;
		this.send();
	}

	value(key: string): unknown {
		return this.user[key] ?? this.defaults[key];
	}

	/** Undefined goes back to the default. */
	async set(key: string, value: unknown): Promise<void> {
		if (value === undefined) delete this.user[key];
		else this.user[key] = value;
		this.send();
		this.changed.fire({ affectsConfiguration: (section) => key === section || key.startsWith(`${section}.`) || section.startsWith(`${key}.`) });
		await opened.store.put('values', [[SETTINGS, { ...this.user }]]);
	}

	section(name?: string) {
		const full = (key: string) => (name ? `${name}.${key}` : key);
		return {
			get: (key: string, fallback?: unknown) => this.value(full(key)) ?? fallback,
			has: (key: string) => this.value(full(key)) !== undefined,
			inspect: (key: string) => ({ key: full(key), defaultValue: this.defaults[full(key)], globalValue: this.user[full(key)] }),
			update: (key: string, value: unknown, _target?: unknown) => this.set(full(key), value),
		};
	}

	private send(): void {
		post({ type: 'settings', values: { ...this.defaults, ...this.user } });
	}
}

export const settings = new Settings();
export const SETTINGS_KEY = SETTINGS;

/** `globalState` and `workspaceState`. */
export class Memory {
	private values: Record<string, unknown>;

	constructor(
		private readonly name: string,
		kept: unknown,
	) {
		this.values = typeof kept === 'object' && kept !== null ? { ...kept } : {};
	}

	get(key: string, fallback?: unknown): unknown {
		return this.values[key] ?? fallback;
	}

	keys(): string[] {
		return Object.keys(this.values);
	}

	async update(key: string, value: unknown): Promise<void> {
		this.values = { ...this.values, [key]: value };
		await opened.store.put('values', [[this.name, this.values]]);
	}

	setKeysForSync(): void {}
}

const states = new Map<string, Memory>();

/** One Memory for each name, filled by the worker before the host code starts. */
export function openState(name: string, kept: unknown): Memory {
	const state = new Memory(name, kept);
	states.set(name, state);
	return state;
}

export function stateOf(name: string): Memory {
	const state = states.get(name);
	if (!state) throw new Error(`${name} is not open yet`);
	return state;
}
