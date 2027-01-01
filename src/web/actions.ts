// The buttons package.json puts in a title: which ones show now, their icon and their name.
import { manifest } from 'strdltn:manifest';
import { el } from '../ui/dom';
import type { Host } from './host';
import { iconHtml } from './icons';
import { matches, type Pressed, written } from './keys';
import { redraw } from './redraw';
import { type Context, holds } from './when';

type Entry = { command: string; when?: string; group?: string };
export interface Command {
	command: string;
	title: string;
	icon?: string;
	key?: string;
}

const isMac = navigator.platform.startsWith('Mac');
/** What only a desktop has: a native editor beside the Strudel editor, other programs, and VS Code's own profile. */
const DESKTOP_ONLY = /^strdltn\.(toggleMode|view\.(text|strudel)|runNativeFm1|stopNativeFm1|flashFm1Hardware|(show|clear)PackCache|copyAudioProbe|openStage|plugins\.|linuxPerformance|performanceCheck)/;
const known = new Map(manifest.commands.map((one) => [one.command, one]));
const keyOf = (one: { key: string; mac?: string }) => (isMac ? one.mac : undefined) ?? one.key;

export class Actions {
	private readonly values = new Map<string, unknown>();
	private readonly described = new Map<string, string>();
	private readonly listeners: (() => void)[] = [];
	private settings: Record<string, unknown> = {};
	private waiting = false;

	constructor(private readonly host: Host) {
		host.on('context', ({ key, value }) => {
			this.values.set(key, value);
			this.changed();
		});
		host.on('describe', ({ view, text }) => {
			this.described.set(view, text);
			this.changed();
		});
		host.on('settings', ({ values }) => {
			this.settings = values;
			this.changed();
		});
	}

	/** A context key of the extension, as its `when` clauses read it. */
	value(key: string): unknown {
		return this.values.get(key);
	}

	/** What a view shows now: the parts of the Devices and the Faders. */
	shownIn(view: string): string {
		return this.described.get(view) ?? '';
	}

	setting(key: string): unknown {
		return this.settings[key];
	}

	/** Calls `run` whenever a button may come or go. */
	watch(run: () => void): void {
		this.listeners.push(run);
	}

	private changed(): void {
		if (this.waiting) return;
		this.waiting = true;
		queueMicrotask(() => {
			this.waiting = false;
			for (const run of this.listeners) run();
		});
	}

	private context(view?: string): Context {
		return (key) => (key === 'view' ? view : key.startsWith('config.') ? this.settings[key.slice('config.'.length)] : this.values.get(key));
	}

	/** Fills `into` with the buttons of a view's title or, without a view, of the open tab's. */
	fill(into: HTMLElement, view?: string): void {
		const context = this.context(view);
		redraw(into, this.title(view).map(({ command }) => this.button(command, context)));
	}

	/** The commands of a view's title or, without a view, of the open tab's, in their order. */
	title(view?: string): Command[] {
		const context = this.context(view);
		const order = (entry: Entry) => Number(entry.group?.split('@')[1] ?? 0);
		const entries = (view ? manifest.viewTitle : manifest.editorTitle).filter((entry) => holds(entry.when, context) && !DESKTOP_ONLY.test(entry.command));
		return entries.sort((a, b) => order(a) - order(b)).map(({ command }) => known.get(command) ?? { command, title: command });
	}

	private button(command: string, context: Context): HTMLButtonElement {
		const { title = command, icon = '', enablement } = known.get(command) ?? {};
		const button = el('button', 'action');
		// The choice of what a view shows says what that is.
		const shown = this.shownIn(command.replace(/\.parts$/, ''));
		if (shown) button.append(el('span', 'choice', shown));
		else button.innerHTML = iconHtml(icon);
		button.disabled = !holds(enablement, context);
		button.title = nameOf(title, this.keyFor(command));
		button.dataset.command = command;
		button.addEventListener('click', () => this.host.run(command));
		return button;
	}

	private keyFor(command: string): string | undefined {
		const binding = manifest.keys.find((one) => one.command === command);
		return binding && written(keyOf(binding));
	}

	/** Every command that can be run now, for the list of commands. */
	commands(): Command[] {
		const context = this.context();
		const hidden = new Set(manifest.palette.filter((entry) => !holds(entry.when, context)).map((entry) => entry.command));
		return manifest.commands.filter(({ command }) => !hidden.has(command) && !DESKTOP_ONLY.test(command)).map((one) => ({ ...one, key: this.keyFor(one.command) }));
	}

	/** The command of a key press, if one is bound to it now. */
	forKey(event: Pressed): string | undefined {
		const context = this.context();
		return manifest.keys.find((one) => matches(keyOf(one), event) && holds(one.when, context) && !DESKTOP_ONLY.test(one.command))?.command;
	}
}

const nameOf = (title: string, key: string | undefined) => title.replace(/^strdltn: /, '') + (key ? ` (${key})` : '');
