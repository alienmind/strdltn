// The settings and what the tool remembers, kept in the browser. The defaults are the ones of package.json.
import type { Settings, Store, Stores } from '../model/model';
import { Signal } from '../model/signal';
import { post } from './shell';
import { opened } from './store';

const SETTINGS = 'settings';
/** Settings of VS Code itself that the tool reads, and where a web page differs from it. */
const HERE: Record<string, unknown> = {
	'editor.fontFamily': "ui-monospace, 'Cascadia Code', Consolas, Menlo, monospace",
	'editor.fontSize': 14,
	// The copies would sit in the browser's storage without an address the engine can load a whole folder from. The
	// browser's own cache keeps the samples.
	'strdltn.remoteSamples.cache': false,
};

type Values = Record<string, unknown>;
const valuesOf = (kept: unknown): Values => (typeof kept === 'object' && kept !== null ? { ...kept } : {});

let defaults: Values = HERE;
let user: Values = {};
const changed = new Signal<(touches: string) => boolean>();

const send = () => post({ type: 'settings', values: { ...defaults, ...user } });

export const settings: Settings = {
	get: <T>(key: string, fallback?: T) => (user[key] ?? defaults[key] ?? fallback) as T,
	set: async (key, value) => {
		const { [key]: _old, ...others } = user;
		user = value === undefined ? others : { ...others, [key]: value };
		send();
		changed.fire((name) => key === name || key.startsWith(`${name}.`) || name.startsWith(`${key}.`));
		await opened.store.put('values', [[SETTINGS, user]]);
	},
	onChange: changed.on,
	show: async () => post({ type: 'openSettings' }),
};

/** The names the values are kept by in the browser: what a visitor has there stays readable. */
const STORES = { user: 'globalState', project: 'workspaceState' } as const;
const remembered: Record<string, Values> = {};

const storeOf = (name: string): Store => ({
	get: <T>(key: string, fallback?: T) => (remembered[name]?.[key] ?? fallback) as T,
	set: async (key, value) => {
		remembered[name] = { ...remembered[name], [key]: value };
		await opened.store.put('values', [[name, remembered[name]]]);
	},
});

export const stores: Stores = { user: storeOf(STORES.user), project: storeOf(STORES.project) };

/** What was kept at the end of the last visit. Before the tool starts. */
export function openValues(kept: ReadonlyMap<string, unknown>, given: Values): void {
	defaults = { ...given, ...HERE };
	user = valuesOf(kept.get(SETTINGS));
	for (const name of Object.values(STORES)) remembered[name] = valuesOf(kept.get(name));
	send();
}
