// What the user is told and asked. The page draws it.
import type { Choice, Log, Notices, PickOptions } from '../model/model';
import { disposable, Signal } from '../model/signal';
import { ask, post } from './shell';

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

/** What ends each task that shows its progress. */
const running = new Map<number, () => void>();
let started = 0;

export const cancelTask = (id: number): void => running.get(id)?.();

export const say = (text: string, ms: number): void => post({ type: 'say', text, ms });

export const notices: Notices = {
	tell: (text, ...buttons) => message('info', text, buttons),
	warn: (text, ...buttons) => message('warning', text, buttons),
	fail: (text, ...buttons) => message('error', text, buttons),
	confirm: ({ text, detail, warning }, ...buttons) => message(warning ? 'warning' : 'info', text, buttons, true, detail),
	hint: (text, ms) => {
		say(text, ms);
		return disposable(() => undefined);
	},
	pick: async (choices, options) => (await choose(choices, false, options))?.[0],
	pickMany: (choices, options) => choose(choices, true, options),
	line: async ({ title, prompt, value, hint, problem, quick }) => {
		for (let shown = value, wrong: string | undefined; ; ) {
			const answer = await ask({ kind: 'input', title, prompt, placeHolder: hint, value: shown, problem: wrong, ...(quick ? { quick } : {}) });
			if (typeof answer !== 'string') return undefined;
			wrong = problem?.(answer);
			if (!wrong) return answer;
			shown = answer;
		}
	},
	status: (command) => {
		const send = (visible: boolean, text = '', tooltip = '', error = false) => post({ type: 'status', id: 'strdltn.status', text, tooltip, command, error, visible });
		return { show: ({ text, hint, bad }) => send(true, text, hint, bad), hide: () => send(false), dispose: () => send(false) };
	},
	during: async ({ title, cancellable = false, quiet = false }, run) => {
		const cancel = new Signal<void>();
		let cancelled = false;
		const line = { type: 'progress' as const, id: ++started, title, cancellable, small: quiet };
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

export const openLog = (_name: string): Log => ({
	line: (text) => post({ type: 'output', lines: `${text}\n` }),
	show: () => post({ type: 'reveal', view: 'output', focus: false }),
	dispose: () => undefined,
});
