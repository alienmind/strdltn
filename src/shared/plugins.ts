// The messages about a song's master plugins between the extension host and the page that makes the sound (the song's
// webview, or the engine page), and what is known of an installed plugin. Read here from `unknown`, field by field.
import { readBytes } from './bytesJson.ts';
import { isPluginId, MAX_STATE } from './masterChain.ts';

/** A plugin installed on this computer. Its files are named by `file`: `<file>.wasm` and, when it has a page, `<file>.html`. */
export interface InstalledPlugin {
	id: string;
	name: string;
	vendor: string;
	version: string;
	features: string[];
	/** The SHA-256 of the .wasm: another build is another file. */
	file: string;
	hasPage: boolean;
	/** Where it was added from, for people. */
	from: string;
	/** The user allowed this build to use the camera or the screen. */
	trusted?: boolean;
}

/** A plugin of the chain as the page loads it. */
export interface PluginLoad {
	slot: number;
	id: string;
	url: string;
	state?: string;
	off?: boolean;
}

export type ToPlugins =
	/** The whole chain, in order, and the slots whose window is open: their plugins run with the song stopped too. */
	| { type: 'plugins'; chain: PluginLoad[]; open: number[] }
	/** A message of the plugin's page. */
	| { type: 'pluginPage'; slot: number; data: Uint8Array };

export type FromPlugins =
	/** Messages for the plugin's page, in order. */
	| { type: 'pluginMessages'; slot: number; messages: Uint8Array[] }
	/** The plugin's state after a change, in base64; none when it is as the plugin starts. */
	| { type: 'pluginState'; slot: number; id: string; state?: string }
	| { type: 'pluginStatus'; slot: number; id: string; ready: boolean; error?: string };

/** The features a plugin asks for access with, and the permissions policy of each. A WebDaw extension of CLAP's list. */
const ACCESS = new Map([
	['webdaw:camera', 'camera'],
	['webdaw:display-capture', 'display-capture'],
]);

/** What the plugin's page wants to use besides the sound. Such a page opens in a browser: a webview has neither. */
export const accessOf = (features: readonly string[]): string[] => features.flatMap((feature) => ACCESS.get(feature) ?? []);

type Fields = Record<string, unknown>;
const isRecord = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value);
const isSlot = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
const isState = (value: unknown): value is string | undefined => value === undefined || (typeof value === 'string' && value.length <= MAX_STATE && /^[A-Za-z0-9+/]*={0,2}$/.test(value));
/** Bytes as postMessage carries them, or as the engine page's JSON does. */
const bytesOf = (value: unknown): Uint8Array | undefined => {
	if (value instanceof ArrayBuffer) return new Uint8Array(value);
	return ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : readBytes(value);
};

function readLoad(value: unknown): PluginLoad | undefined {
	if (!isRecord(value) || !isSlot(value.slot) || typeof value.id !== 'string' || typeof value.url !== 'string' || !isState(value.state)) return undefined;
	return { slot: value.slot, id: value.id, url: value.url, ...(value.state ? { state: value.state } : {}), ...(value.off === true ? { off: true } : {}) };
}

/** A message for the page, checked; undefined for anything else. */
export function readToPlugins(value: unknown): ToPlugins | undefined {
	if (!isRecord(value)) return undefined;
	if (value.type === 'pluginPage') {
		const data = bytesOf(value.data);
		return isSlot(value.slot) && data ? { type: 'pluginPage', slot: value.slot, data } : undefined;
	}
	if (value.type !== 'plugins' || !Array.isArray(value.chain) || !Array.isArray(value.open) || !value.open.every(isSlot)) return undefined;
	const chain = value.chain.map(readLoad).filter((load) => load !== undefined);
	return chain.length === value.chain.length ? { type: 'plugins', chain, open: value.open } : undefined;
}

/** A message of the page, checked; undefined for anything else. */
export function readFromPlugins(value: unknown): FromPlugins | undefined {
	if (!isRecord(value) || !isSlot(value.slot)) return undefined;
	const { type, slot, id } = value;
	if (type === 'pluginMessages') {
		const messages = Array.isArray(value.messages) ? value.messages.map(bytesOf) : [undefined];
		return messages.every((m) => m !== undefined) ? { type, slot, messages: messages as Uint8Array[] } : undefined;
	}
	if (typeof id !== 'string' || !isPluginId(id)) return undefined;
	if (type === 'pluginState') return isState(value.state) ? { type, slot, id, ...(value.state ? { state: value.state } : {}) } : undefined;
	if (type !== 'pluginStatus' || typeof value.ready !== 'boolean') return undefined;
	return { type, slot, id, ready: value.ready, ...(typeof value.error === 'string' ? { error: value.error.slice(0, 500) } : {}) };
}
