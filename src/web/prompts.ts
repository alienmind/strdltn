// The questions of the extension and its notices: a message with buttons in the corner, a list to pick from, a field,
// files from the computer, and how far something has come.
import type { PickItem, Question, ToShell, Upload } from '../host/web/protocol';
import { closeButton } from '../ui/closeButton';
import { el } from '../ui/dom';
import { isTouch } from '../ui/touch';
import { openDialog } from './dialog';
import type { Host } from './host';
import { withIcons } from './icons';

type Of<K extends Question['kind']> = Extract<Question, { kind: K }>;
type Progress = Extract<ToShell, { type: 'progress' }>;

const NOTICE_MS = 12_000;
const SHORT_LIST = 25;

export async function readUploads(list: Iterable<File>): Promise<Upload[]> {
	return Promise.all([...list].map(async (file) => ({ name: file.webkitRelativePath || file.name, data: new Uint8Array(await file.arrayBuffer()) })));
}

/** The files the user picks, or nothing. */
export function pickFiles(accept: string[], many: boolean): Promise<Upload[] | undefined> {
	return new Promise((resolve) => {
		const input = Object.assign(el('input'), { type: 'file', multiple: many, accept: accept.join(',') });
		input.addEventListener('change', () => void readUploads(input.files ?? []).then(resolve));
		input.addEventListener('cancel', () => resolve(undefined));
		input.click();
	});
}

export class Prompts {
	private readonly notices = el('div', 'notices');
	private readonly progress = new Map<number, HTMLElement>();

	constructor(private readonly host: Host) {
		document.body.append(this.notices);
		host.on('ask', ({ id, question }) => this.ask(question, (value) => host.post({ type: 'answer', id, value })));
		host.on('progress', (message) => this.showProgress(message));
	}

	/** A notice of the page itself. */
	notice(text: string, level: 'info' | 'warning' | 'error' = 'info', buttons: string[] = []): Promise<number | undefined> {
		return new Promise((resolve) => this.message({ kind: 'message', level, text, modal: false, buttons }, (value) => resolve(value as number | undefined)));
	}

	/** `stays`: true for a row that was answered with the list still open. */
	pick(items: PickItem[], title: string, placeHolder: string, stays?: (row: number) => boolean): Promise<number | undefined> {
		return new Promise((resolve) => this.list({ kind: 'pick', items, many: false, title, placeHolder }, (value) => resolve((value as number[] | undefined)?.[0]), stays));
	}

	/** A line of text, or undefined when the question was closed. */
	line(title: string): Promise<string | undefined> {
		return new Promise((resolve) => this.input({ kind: 'input', title }, (value) => resolve(value as string | undefined)));
	}

	private ask(question: Question, answer: (value: unknown) => void): void {
		switch (question.kind) {
			case 'message':
				return question.modal ? this.modal(question, answer) : this.message(question, answer);
			case 'pick':
				return this.list(question, answer);
			case 'input':
				return this.input(question, answer);
			case 'open':
				return this.open(question, answer);
		}
	}

	private message({ level, text, buttons }: Of<'message'>, answer: (value: unknown) => void): void {
		const notice = this.notices.appendChild(el('div', `notice ${level}`));
		notice.setAttribute('role', level === 'info' ? 'status' : 'alert');
		const done = (value?: number) => {
			clearTimeout(timer);
			notice.remove();
			answer(value);
		};
		// One without a question goes by itself. An error stays until it was seen.
		const timer = buttons.length || level === 'error' ? undefined : setTimeout(done, NOTICE_MS);
		notice.append(el('p', undefined, text), closeButton(() => done()));
		if (buttons.length) notice.append(this.buttons(buttons, done));
	}

	private buttons(names: string[], done: (value: number) => void): HTMLElement {
		const row = el('div', 'buttons');
		names.forEach((name, i) => {
			const button = row.appendChild(el('button', i ? 'plain' : 'plain first', name));
			button.addEventListener('click', () => done(i));
		});
		return row;
	}

	private modal({ text, detail, buttons }: Of<'message'>, answer: (value: unknown) => void): void {
		let value: number | undefined;
		const dialog = openDialog(buttons.length ? 'Question' : 'Message', 'question', () => answer(value));
		dialog.body.append(el('p', 'asked', text), ...(detail ? [el('p', 'detail', detail)] : []));
		const row = this.buttons(buttons.length ? buttons : ['OK'], (i) => {
			value = buttons.length ? i : undefined;
			dialog.close();
		});
		if (buttons.length) row.append(Object.assign(el('button', 'plain', 'Cancel'), { onclick: dialog.close }));
		dialog.body.append(row);
		row.querySelector('button')?.focus();
	}

	private list({ items, many, title, placeHolder }: Of<'pick'>, answer: (value: unknown) => void, stays?: (row: number) => boolean): void {
		let value: number[] | undefined;
		const dialog = openDialog(title || placeHolder || 'Choose', `pick${title ? '' : ' no-title'}`, () => answer(value));
		const field = Object.assign(el('input', 'field'), { type: 'text', placeholder: placeHolder ?? '' });
		const rows = el('div', 'pick-rows');
		const picked = new Set(items.flatMap((item, i) => (item.picked ? [i] : [])));
		const finish = (chosen: number[]) => {
			value = chosen;
			dialog.close();
		};
		const choose = (i: number) => {
			if (!many) return stays?.(i) ? undefined : finish([i]);
			if (!picked.delete(i)) picked.add(i);
			all[i]!.classList.toggle('picked', picked.has(i));
		};
		const all = items.map((item, i) => {
			const row = rows.appendChild(el('button', `pick-row${many && picked.has(i) ? ' picked' : ''}`));
			if (many) row.append(el('span', 'tick'));
			const name = row.appendChild(el('span', 'pick-name'));
			withIcons(name, item.label);
			if (item.description) row.append(el('span', 'pick-more', item.description));
			if (item.detail) row.append(el('span', 'pick-detail', item.detail));
			row.addEventListener('click', () => choose(i));
			return row;
		});
		const seen = () => all.filter((row) => !row.hidden);
		const mark = (row: HTMLElement | undefined) => {
			for (const one of all) one.classList.toggle('at', one === row);
			row?.scrollIntoView({ block: 'nearest' });
		};
		field.addEventListener('input', () => {
			const words = field.value.toLowerCase().split(/\s+/).filter(Boolean);
			for (const [i, row] of all.entries()) row.hidden = !words.every((word) => `${items[i]!.label} ${items[i]!.description ?? ''} ${items[i]!.detail ?? ''}`.toLowerCase().includes(word));
			mark(seen()[0]);
		});
		field.addEventListener('keydown', (event) => {
			const at = seen().findIndex((row) => row.classList.contains('at'));
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') mark(seen()[Math.min(Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1)), seen().length - 1)]);
			else if (event.key === 'Enter' && at >= 0) choose(all.indexOf(seen()[at]!));
			else return;
			event.preventDefault();
		});
		dialog.body.append(field, rows);
		if (many) dialog.body.append(this.buttons(['OK'], () => finish([...picked].sort((a, b) => a - b))));
		mark(all[0]);
		// On a touch screen the field would open the keyboard over the list: a short list has no field there.
		if (!isTouch()) return field.focus();
		field.hidden = items.length <= SHORT_LIST;
		rows.tabIndex = -1;
		rows.focus();
	}

	private input({ title, prompt, value: first = '', placeHolder, problem, quick }: Of<'input'>, answer: (value: unknown) => void): void {
		let value: string | undefined;
		const dialog = openDialog(title ?? prompt ?? '', 'input', () => answer(value));
		const form = el('form');
		const field = Object.assign(el('input', 'field'), { type: 'text', value: first, placeholder: placeHolder ?? '' });
		form.append(...(title && prompt ? [el('p', 'detail', prompt)] : []), field, el('p', 'problem', problem ?? ''), this.buttons(['OK'], () => undefined));
		form.addEventListener('submit', (event) => {
			event.preventDefault();
			value = field.value;
			dialog.close();
		});
		if (quick) {
			const row = this.buttons(quick, (i) => {
				value = quick[i];
				dialog.close();
			});
			row.classList.add('quick');
			[...row.children].forEach((button, i) => button.classList.toggle('first', quick[i] === first));
			dialog.body.append(row);
		}
		dialog.body.append(form);
		// The usual answers are there to tap: the field would cover them with the keyboard.
		if (quick && isTouch()) return field.blur();
		field.focus();
		// The name without its ending, as when a file is renamed.
		field.setSelectionRange(0, first.replace(/\.\w+$/, '').length);
	}

	/** A file dialog needs a click in the page, and the one that led here can be too long ago: the button is that click. */
	private open({ accept, many }: Of<'open'>, answer: (value: unknown) => void): void {
		if (navigator.userActivation?.isActive !== false) return void pickFiles(accept, many).then(answer);
		let value: Upload[] | undefined;
		const dialog = openDialog('Files from your computer', 'question', () => answer(value));
		dialog.body.append(
			this.buttons(['Choose...'], () => {
				void pickFiles(accept, many).then((files) => {
					value = files;
					dialog.close();
				});
			}),
		);
	}

	private showProgress({ id, title, message, cancellable, small, done }: Progress): void {
		const known = this.progress.get(id);
		if (done) {
			known?.remove();
			this.progress.delete(id);
			return;
		}
		if (small) return;
		const notice = known ?? this.notices.appendChild(el('div', 'notice info working'));
		this.progress.set(id, notice);
		notice.replaceChildren(el('p', undefined, [title, message].filter(Boolean).join(': ')));
		if (cancellable) notice.append(this.buttons(['Cancel'], () => this.host.post({ type: 'cancel', id })));
	}
}
