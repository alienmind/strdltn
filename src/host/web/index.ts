// The model on the web page: what `#host` is in the web build. It runs in the worker; the page (src/web/) draws and asks.
import { eachArg } from '../model/args';
import type { Actions, Choice, Desk, Log, Notices, PickOptions, Settings, Store, Stores } from '../model/model';
import { Place } from '../model/place';
import { disposable, Signal } from '../model/signal';
import { executeCommand, commandNames, registerCommand } from './commands';
import { placeOf, uriOf } from './project';
import { running, startTask, StatusBarItem } from './prompts';
import { settings as kept, stateOf } from './settings';
import { ask, post } from './shell';
import { Uri } from './uri';

export * from '../model/model';
export * from '../model/place';
export * from '../model/signal';
export * from '../model/song';
export * from '../model/tabs';
export * from '../model/views';
export { documentOf, songOf, songs } from './documents';
export { problems, tabs, texts } from './tabs';
export { disk, home, placeOf, project, uriOf } from './project';

export const settings: Settings = {
	get: <T>(key: string, fallback?: T) => (kept.value(key) ?? fallback) as T,
	set: (key, value) => kept.set(key, value),
	onChange: (listener) => kept.onDidChange((event) => listener((touches) => event.affectsConfiguration(touches))),
};

const outward = (value: unknown) => (Place.is(value) ? uriOf(value) : value);
const inward = (value: unknown) => (value instanceof Uri ? placeOf(value) : value);

export const actions: Actions = {
	register: (name, run) => registerCommand(name, (...args: unknown[]) => (run as (...args: unknown[]) => unknown)(...eachArg(args, inward))),
	run: async <T>(name: string, ...args: unknown[]) => (await executeCommand(name, ...eachArg(args, outward))) as T,
	names: async () => commandNames(),
};

type Level = 'info' | 'warning' | 'error';

async function message(level: Level, text: string, buttons: string[], modal = false, detail?: string): Promise<string | undefined> {
	const answer = await ask({ kind: 'message', level, text, modal, buttons, ...(detail ? { detail } : {}) });
	return typeof answer === 'number' ? buttons[answer] : undefined;
}

/** The page's list has no headings, so they are left out. */
async function choose<T extends Choice>(choices: readonly T[], many: boolean, { title, hint }: PickOptions = {}): Promise<T[] | undefined> {
	const all = choices.filter((choice) => !choice.heading);
	const items = all.map(({ label, description, detail, picked }) => ({ label, description, detail, picked }));
	const answer = await ask({ kind: 'pick', items, many, title, placeHolder: hint });
	return Array.isArray(answer) ? answer.map((i) => all[i as number]!) : undefined;
}

export const notices: Notices = {
	tell: (text, ...buttons) => message('info', text, buttons),
	warn: (text, ...buttons) => message('warning', text, buttons),
	fail: (text, ...buttons) => message('error', text, buttons),
	confirm: ({ text, detail, warning }, ...buttons) => message(warning ? 'warning' : 'info', text, buttons, true, detail),
	hint: (text, ms) => {
		post({ type: 'say', text, ms });
		return disposable(() => undefined);
	},
	pick: async (choices, options) => (await choose(choices, false, options))?.[0],
	pickMany: (choices, options) => choose(choices, true, options),
	line: async ({ title, prompt, value, hint, problem }) => {
		for (let shown = value, wrong: string | undefined; ; ) {
			const answer = await ask({ kind: 'input', title, prompt, placeHolder: hint, value: shown, problem: wrong });
			if (typeof answer !== 'string') return undefined;
			wrong = problem?.(answer);
			if (!wrong) return answer;
			shown = answer;
		}
	},
	status: (action) => {
		const line = new StatusBarItem('strdltn.status');
		line.command = action;
		return {
			show: ({ text, hint, bad }) => {
				line.text = text;
				line.tooltip = hint;
				line.backgroundColor = bad;
				line.show();
			},
			hide: () => line.hide(),
			dispose: () => line.hide(),
		};
	},
	during: async ({ title, cancellable = false, quiet = false }, run) => {
		const cancel = new Signal<void>();
		let cancelled = false;
		const line = { type: 'progress' as const, id: startTask(), title, cancellable, small: quiet };
		running.set(line.id, () => {
			cancelled = true;
			cancel.fire();
		});
		post(line);
		try {
			return await run({
				report: (text) => text && post({ ...line, message: text }),
				get cancelled() {
					return cancelled;
				},
				onCancel: cancel.on,
			});
		} finally {
			running.delete(line.id);
			post({ ...line, done: true });
		}
	},
};

export const desk: Desk = {
	copy: async (text) => post({ type: 'clipboard', text }),
	browse: async (address) => {
		await executeCommand('strdltn.web.openExternal', address);
		return true;
	},
	about: { app: 'strdltn web', host: 'web', version: '-', ui: 'Web' },
};

export const openLog = (_name: string): Log => ({
	line: (text) => post({ type: 'output', lines: `${text}\n` }),
	show: () => post({ type: 'reveal', view: 'output', focus: false }),
	dispose: () => undefined,
});

const storeOf = (name: 'globalState' | 'workspaceState'): Store => ({
	get: <T>(key: string, fallback?: T) => stateOf(name).get(key, fallback) as T,
	set: (key, value) => stateOf(name).update(key, value),
});

export const stores: Stores = { user: storeOf('globalState'), project: storeOf('workspaceState') };
export { views } from './views';
