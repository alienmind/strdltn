// One row of the Browser's list: a place, a sound, a song, a piece of code.
import { type CatalogItem, colorsOf, opens } from '../shared/catalog.ts';
import { DROP_MIME, dropLine } from '../shared/drop.ts';
import { machineOf } from '../shared/rack/machines.ts';
import { iconOf, sourceOf, variationLabel, wordOf } from '../shared/rowText.ts';
import { el } from '../ui/dom.ts';
import { machinePicture } from '../ui/machinePicture.ts';
import { type App, type ItemRow, type Row, rowKey, variationOf } from './app.ts';
import { button } from './button.ts';
import { icon } from './icons.ts';
import { mainAction } from './itemMenu.ts';

export interface RowHooks {
	open: boolean;
	/** Shows or hides the variations. */
	toggle(): void;
	menu(at: { clientX: number; clientY: number }): void;
}

const iconSpan = (name: string, className = 'row-icon'): HTMLElement => {
	const span = el('span', className);
	span.innerHTML = icon(name);
	return span;
};

export function drawRow(app: App, row: Row, hooks: RowHooks): HTMLElement {
	const node = el('div', `row row-${row.type}`);
	node.setAttribute('role', 'option');
	if (row.type === 'place') placeRow(app, node, row.place, hooks);
	else itemRow(app, node, row, hooks);
	return node;
}

function placeRow({ post }: App, node: HTMLElement, place: Extract<Row, { type: 'place' }>['place'], hooks: RowHooks): void {
	const machine = machineOf(place.bank);
	node.append(machine ? machinePicture(machine) : iconSpan(place.icon), el('span', 'label', place.label), el('span', 'detail'));
	if (place.title) node.title = place.title;
	const actions = node.appendChild(el('span', 'actions'));
	const { insert } = place;
	if (insert) actions.append(button('insert', `Put ${insert} at the cursor`, () => post({ type: 'insertText', text: insert })));
	if (place.saved) actions.append(more(hooks));
	if (place.count !== undefined) node.append(el('span', 'count', String(place.count)));
	node.append(iconSpan('chevron', 'into'));
}

/** Under a finger it is the row's one button. */
const more = (hooks: RowHooks): HTMLElement =>
	button('more', 'More...', (event) => hooks.menu(event), 'icon-button more');

function itemRow(app: App, node: HTMLElement, row: ItemRow, hooks: RowHooks): void {
	const { model, sound } = app;
	const { item } = row;
	const playing = sound.key === rowKey(row);
	node.classList.toggle('previewing', playing);
	const twisty = node.appendChild(el('span', `twisty${hooks.open ? ' open' : ''}`));
	if (row.type === 'item' && item.count) {
		twisty.innerHTML = icon('chevron');
		node.setAttribute('aria-expanded', String(hooks.open));
		twisty.addEventListener('click', (event) => {
			event.stopPropagation();
			hooks.toggle();
		});
	}
	node.append(iconSpan(iconOf(item)), el('span', 'label', row.type === 'variation' ? variationLabel(item, row.index) : item.label));
	const word = row.type === 'item' ? wordOf(item) : '';
	if (word) node.append(el('span', 'word', word));
	if (playing) node.append(movingBars());
	node.append(el('span', 'detail', row.type === 'item' ? sourceOf(item, model.filter) : ''));
	const squares = node.appendChild(el('span', 'squares'));
	for (const color of colorsOf(item, model.user)) squares.appendChild(el('span', 'sq')).style.background = `var(--c${color})`;
	node.append(rowActions(app, row, playing, hooks));
	if (row.type === 'item' && item.count) {
		const count = node.appendChild(el('span', 'count', String(item.count)));
		count.title = `${item.count} variations: the arrow shows them`;
	}
	draggable(app, node, row);
}

function movingBars(): HTMLElement {
	const bars = el('span', 'mini-eq');
	bars.append(el('i'), el('i'), el('i'));
	return bars;
}

function rowActions({ post, sound }: App, row: ItemRow, playing: boolean, hooks: RowHooks): HTMLElement {
	const { item } = row;
	const actions = el('span', 'actions');
	if (item.sound && !item.externalUrl) actions.append(button(playing ? 'stop' : 'play', playing ? 'Stop (Space)' : 'Play (Space)', () => sound.toggle(row)));
	const main = mainAction(item);
	actions.append(button(main.icon, `${main.title} (${item.kind === 'snippet' || !opens(item) ? 'Enter' : 'double click'})`, () => post(main.message(variationOf(row)))));
	actions.append(more(hooks));
	return actions;
}

/** Into a song, a part or a cell. A plugin goes on the song's master, not where it is dropped. */
function draggable({ post }: App, node: HTMLElement, row: ItemRow): void {
	const { item } = row;
	node.draggable = item.kind !== 'plugin';
	node.addEventListener('dragstart', (event) => dragItem(event, item, variationOf(row), dropLine(item, '', variationOf(row)).line, post));
	node.addEventListener('dragend', (event) => dragEnded(event, post));
}

export function dragItem(event: DragEvent, item: CatalogItem, index: number | undefined, text: string, post: App['post'], trim?: string): void {
	if (!event.dataTransfer) return;
	event.dataTransfer.effectAllowed = 'copy';
	event.dataTransfer.setData(DROP_MIME, JSON.stringify({ id: item.id, index }));
	event.dataTransfer.setData('text/plain', text);
	post({ type: 'dragItem', id: item.id, index, ...(trim ? { trim } : {}) });
}

/** Tells the host a drag ended, and whether it was let go outside this page (the drop relay). */
export function dragEnded(event: DragEvent, post: App['post']): void {
	// Where it was let go, not the drop effect: a release on a target that cannot take drops and
	// a release on the Browser itself both end with `none`.
	const outside = event.clientX < 0 || event.clientY < 0 || event.clientX > innerWidth || event.clientY > innerHeight;
	post({ type: 'dragEnd', outside });
}
