// What scripts/build-web.mjs puts into the bundles.
declare module 'strdltn:files' {
	import type { PageFile } from './fileTree';
	/** The files that come with the page, by their path in the project. */
	export const pageFiles: Record<string, PageFile>;
}
declare module 'strdltn:manifest' {
	export interface MenuEntry {
		command: string;
		when?: string;
		group?: string;
	}
	export interface SettingEntry {
		title: string;
		type?: string | string[];
		enum?: unknown[];
		enumDescriptions?: string[];
		description: string;
		default?: unknown;
		minimum?: number;
		maximum?: number;
	}
	/** The parts of package.json the page draws from: the commands, their menus and keys, and the settings. */
	export const manifest: {
		version: string;
		commands: { command: string; title: string; icon?: string; enablement?: string }[];
		viewTitle: MenuEntry[];
		editorTitle: MenuEntry[];
		palette: MenuEntry[];
		keys: { command: string; key: string; mac?: string; when?: string }[];
		settings: { title: string; settings: [string, SettingEntry][] }[];
	};
}
