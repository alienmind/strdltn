// The questions, notices and small signs of `vscode.window`. The page draws them.
import { EventEmitter } from './basics';
import { files, DOWNLOAD_SCHEME, PICKED } from './files';
import type { PickItem, Upload } from './protocol';
import { ask, post } from './shell';
import { Uri } from './uri';

type Button = string | { title: string };
const titleOf = (button: Button) => (typeof button === 'string' ? button : button.title);

/** `showInformationMessage` and its two sisters: the text, perhaps options, and the buttons. */
export function message(level: 'info' | 'warning' | 'error') {
	return async (text: string, ...rest: unknown[]): Promise<Button | undefined> => {
		const options = typeof rest[0] === 'object' && rest[0] !== null && !('title' in rest[0]) ? (rest.shift() as { modal?: boolean; detail?: string }) : {};
		const buttons = rest as Button[];
		const answer = await ask({ kind: 'message', level, text, modal: !!options.modal, buttons: buttons.map(titleOf), ...(options.detail ? { detail: options.detail } : {}) });
		return typeof answer === 'number' ? buttons[answer] : undefined;
	};
}

/** A line between the choices of a list. The page's list has none, so they are left out. */
export enum QuickPickItemKind {
	Separator = -1,
	Default = 0,
}

export async function showQuickPick<T extends string | PickItem>(list: readonly T[] | Promise<readonly T[]>, options: { canPickMany?: boolean; title?: string; placeHolder?: string } = {}): Promise<T | T[] | undefined> {
	const all = (await list).filter((item) => typeof item === 'string' || item.kind !== QuickPickItemKind.Separator);
	const items = all.map((item) => (typeof item === 'string' ? { label: item } : { label: item.label, description: item.description, detail: item.detail, picked: item.picked }));
	const { title, placeHolder } = options;
	const answer = await ask({ kind: 'pick', items, many: !!options.canPickMany, title, placeHolder });
	if (!Array.isArray(answer)) return undefined;
	const chosen = answer.map((i) => all[i as number]!);
	return options.canPickMany ? chosen : chosen[0];
}

export async function showInputBox(options: { title?: string; prompt?: string; value?: string; placeHolder?: string; validateInput?(value: string): unknown } = {}): Promise<string | undefined> {
	const { title, prompt, placeHolder } = options;
	let { value } = options;
	let problem: string | undefined;
	for (;;) {
		const answer = await ask({ kind: 'input', title, prompt, placeHolder, value, problem });
		if (typeof answer !== 'string') return undefined;
		const said = await options.validateInput?.(answer);
		if (!said) return answer;
		problem = typeof said === 'string' ? said : String((said as { message?: string }).message);
		value = answer;
	}
}

type Filters = Record<string, string[]>;

export async function showOpenDialog(options: { canSelectMany?: boolean; filters?: Filters } = {}): Promise<Uri[] | undefined> {
	const accept = Object.values(options.filters ?? {}).flat().filter((ending) => ending !== '*').map((ending) => `.${ending}`);
	const answer = await ask({ kind: 'open', accept, many: !!options.canSelectMany });
	if (!Array.isArray(answer) || !answer.length) return undefined;
	const uris: Uri[] = [];
	for (const { name, data } of answer as Upload[]) {
		const uri = Uri.file(`${PICKED}/${name.replace(/\//g, '_')}`);
		await files.writeFile(uri, data);
		uris.push(uri);
	}
	return uris;
}

/** What is written to it becomes a download: the browser asks where it goes, or puts it with the others. */
export async function showSaveDialog(options: { defaultUri?: Uri } = {}): Promise<Uri | undefined> {
	return Uri.from({ scheme: DOWNLOAD_SCHEME, path: `/${options.defaultUri?.path.split('/').pop() ?? 'file'}` });
}

export enum ProgressLocation {
	SourceControl = 1,
	Window = 10,
	Notification = 15,
}

/** What ends each task that shows its progress. */
export const running = new Map<number, () => void>();
let started = 0;
export const startTask = (): number => ++started;

export async function withProgress<T>(
	options: { location: ProgressLocation; title?: string; cancellable?: boolean },
	task: (progress: { report(value: { message?: string; increment?: number }): void }, token: { isCancellationRequested: boolean; onCancellationRequested: EventEmitter<void>['event'] }) => Promise<T>,
): Promise<T> {
	const id = startTask();
	const cancelled = new EventEmitter<void>();
	const token = { isCancellationRequested: false, onCancellationRequested: cancelled.event };
	running.set(id, () => {
		token.isCancellationRequested = true;
		cancelled.fire();
	});
	const line = { type: 'progress' as const, id, title: options.title ?? '', cancellable: !!options.cancellable, small: options.location !== ProgressLocation.Notification };
	post(line);
	try {
		return await task({ report: ({ message: text }) => text && post({ ...line, message: text }) }, token);
	} finally {
		running.delete(id);
		post({ ...line, done: true });
	}
}

export const cancelProgress = (id: number): void => running.get(id)?.();

export function createOutputChannel(_name: string) {
	const append = (lines: string) => post({ type: 'output', lines });
	return {
		name: 'strdltn',
		append,
		appendLine: (line: string) => append(`${line}\n`),
		clear: () => undefined,
		replace: (text: string) => append(text),
		show: () => post({ type: 'reveal', view: 'output', focus: false }),
		hide: () => undefined,
		dispose: () => undefined,
	};
}

/** The parts of it are set one by one: what shows is sent once they are all there. */
export class StatusBarItem {
	private readonly values: Record<string, unknown> = {};
	private visible = false;
	private waiting = false;
	declare text: string;
	declare tooltip: string | undefined;
	declare command: string | undefined;
	declare backgroundColor: unknown;
	declare name: string | undefined;

	constructor(readonly id: string) {
		for (const key of ['text', 'tooltip', 'command', 'backgroundColor', 'name'])
			Object.defineProperty(this, key, {
				get: () => this.values[key],
				set: (value: unknown) => {
					this.values[key] = value;
					this.send();
				},
			});
	}

	show(): void {
		this.visible = true;
		this.send();
	}
	hide(): void {
		this.visible = false;
		this.send();
	}
	dispose(): void {
		this.hide();
	}

	private send(): void {
		if (this.waiting) return;
		this.waiting = true;
		queueMicrotask(() => {
			this.waiting = false;
			post({ type: 'status', id: this.id, text: this.text ?? '', tooltip: this.tooltip ?? '', error: !!this.backgroundColor, visible: this.visible, ...(this.command ? { command: this.command } : {}) });
		});
	}
}

export function setStatusBarMessage(text: string, until?: number | Promise<unknown>) {
	post({ type: 'say', text, ms: typeof until === 'number' ? until : 5000 });
	return { dispose: () => undefined };
}
