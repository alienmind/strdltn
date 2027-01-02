// The pieces the pages of git are made of: a row, a button that waits for its work, and the lines of a comparison.
import type { FileDiff } from '../../shared/git/repo';
import type { Change } from '../../shared/git/tree';
import { el } from '../../ui/dom';

/** A button that cannot be pressed again while its work goes on. */
export function workButton(label: string, run: () => Promise<unknown> | void, className = 'plain'): HTMLButtonElement {
	const button = el('button', className, label);
	button.type = 'button';
	button.addEventListener('click', () => {
		const work = run();
		if (!work) return;
		button.disabled = true;
		void work.finally(() => (button.disabled = false));
	});
	return button;
}

/** A line with a name to tap, what is known of it, and its own buttons at the end. */
export function row(name: string, detail: string, open?: () => void, ...more: HTMLElement[]): HTMLElement {
	const line = el('div', 'git-row');
	const title = line.appendChild(el(open ? 'button' : 'div', 'git-name'));
	title.append(el('span', undefined, name), ...(detail ? [el('span', 'detail', detail)] : []));
	if (open) title.addEventListener('click', open);
	line.append(...more);
	return line;
}

export const buttonRow = (...buttons: HTMLElement[]): HTMLElement => {
	const line = el('div', 'git-buttons');
	line.append(...buttons);
	return line;
};

const WORDS = { added: 'new', changed: 'changed', removed: 'removed' } satisfies Record<Change['kind'], string>;
export const changeWord = ({ kind }: Change): string => WORDS[kind];

export const dateOf = (time: number): string => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export const hourOf = (time: number): string => new Date(time).toLocaleTimeString(undefined, { timeStyle: 'short' });

const sizeOf = (bytes: number | undefined): string => (bytes === undefined ? 'not there' : `${Math.ceil(bytes / 1000)} KB`);

export function diffView(diff: FileDiff): HTMLElement {
	if (diff.kind === 'other') return el('p', 'detail', `Not a text. Before: ${sizeOf(diff.before)}. After: ${sizeOf(diff.after)}.`);
	if (!diff.hunks.length) return el('p', 'detail', 'No line is different.');
	const view = el('div', 'git-diff');
	const signs = { same: ' ', added: '+', removed: '-' } as const;
	for (const { before, after, lines } of diff.hunks) {
		view.append(el('div', 'git-place', `Line ${after}${before === after ? '' : `, before it was ${before}`}`));
		for (const { kind, text } of lines) view.append(el('div', `git-line ${kind}`, `${signs[kind]} ${text}`));
	}
	return view;
}
