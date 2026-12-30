// The small questions of the Browser: the name of a saved search or a color, and the tags of the picked rows.
import { type CatalogItem, tagsOf } from '../shared/catalog.ts';
import { el } from '../ui/dom.ts';
import { closePopover, isOpen, openPopover } from '../ui/popover.ts';
import type { App } from './app.ts';

function openDialog(title: string, body: HTMLElement[], ok: string, run: () => void): void {
	const dialog = el('div', 'dialog');
	dialog.setAttribute('role', 'dialog');
	dialog.setAttribute('aria-label', title);
	const buttons = el('div', 'buttons');
	buttons.appendChild(el('button', '', 'Cancel')).addEventListener('click', closePopover);
	const primary = buttons.appendChild(el('button', 'primary', ok));
	primary.addEventListener('click', () => {
		run();
		if (isOpen(dialog)) closePopover();
	});
	dialog.append(el('h4', '', title), ...body, buttons);
	dialog.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'text') primary.click();
	});
	openPopover(dialog);
	dialog.querySelector<HTMLInputElement>('input[type=text]')?.focus();
}

function textField(value: string, placeholder: string): HTMLInputElement {
	const input = el('input');
	input.type = 'text';
	input.value = value;
	input.placeholder = placeholder;
	return input;
}

export function renameColor({ model, post }: App, color: number): void {
	const name = model.user.colorNames[color - 1] ?? '';
	const field = textField(name, 'Name');
	openDialog(`Rename the color "${name}"`, [field], 'Rename', () => post({ type: 'renameColor', color, name: field.value }));
}

export function saveSearch({ model, post }: App): void {
	const { query, category, place, builtin, color, chips } = model.filter;
	const proposal = query.trim() || chips.map((chip) => chip.slice(chip.indexOf('/') + 1)).join(' ') || (color ? model.user.colorNames[color - 1] : undefined) || 'My search';
	const field = textField(proposal, 'Name');
	openDialog('Save this search as a place', [field], 'Save', () => {
		const name = field.value.trim();
		if (name) post({ type: 'saveSearch', search: { name, query, category, place, builtin, color, chips: [...chips] } });
	});
}

interface TagBox {
	tag: string;
	input: HTMLInputElement;
	/** Only some of the items have it, and the user did not touch it: it stays that way. */
	mixed: boolean;
}

function tagBox(tag: string, targets: CatalogItem[], app: App): TagBox & { label: HTMLElement } {
	const have = targets.filter((item) => tagsOf(item, app.model.user).includes(tag)).length;
	const label = el('label');
	const input = label.appendChild(el('input'));
	input.type = 'checkbox';
	input.checked = have === targets.length;
	input.indeterminate = have > 0 && have < targets.length;
	label.append(el('span', '', tag.slice('Tag/'.length)));
	const box = { tag, input, mixed: input.indeterminate, label };
	input.addEventListener('change', () => (box.mixed = false));
	return box;
}

/** The free tags of the picked rows: a box for every free tag in use, and a field for new ones. */
export function editTags(app: App): void {
	const { model, list, post } = app;
	const targets = list.items();
	if (!targets.length) return;
	const known = new Set(model.items.flatMap((item) => tagsOf(item, model.user)).filter((tag) => tag.startsWith('Tag/')));
	const boxes = [...known].sort((a, b) => a.localeCompare(b)).map((tag) => tagBox(tag, targets, app));
	const fresh = textField('', 'New tags, separated by commas');
	openDialog(targets.length === 1 ? `Tags of "${targets[0]?.label}"` : `Tags of ${targets.length} items`, [fresh, ...boxes.map(({ label }) => label)], 'Apply', () => {
		const set = (on: boolean) => boxes.filter(({ mixed, input }) => !mixed && input.checked === on).map(({ tag }) => tag);
		const words = fresh.value.split(',').map((word) => word.trim()).filter(Boolean);
		post({ type: 'tags', ids: targets.map((item) => item.id), add: [...set(true), ...words.map((word) => `Tag/${word}`)], remove: set(false) });
	});
}
