// The tree beside the list of a wide Browser: the places, to go to in one click. The list then shows items only.
import { treeRows, type TreeRow } from '../shared/places.ts';
import { machineOf } from '../shared/rack/machines.ts';
import { el } from '../ui/dom.ts';
import { machinePicture } from '../ui/machinePicture.ts';
import { showMenu } from '../ui/menu.ts';
import type { App } from './app.ts';
import { button } from './button.ts';
import { icon } from './icons.ts';

export class Tree {
	readonly root = el('div', 'tree');

	constructor(private readonly app: App) {
		this.root.setAttribute('role', 'tree');
		this.root.setAttribute('aria-label', 'Places');
		this.root.addEventListener('keydown', (event) => this.key(event));
	}

	draw(): void {
		const { items, user, filter, tree } = this.app.model;
		const focused = document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
		const top = this.root.scrollTop;
		const rows = treeRows(items, user, filter, tree);
		const tabbed = rows.find((row) => row.active) ?? rows[0];
		this.root.replaceChildren(...rows.map((row) => this.rowNode(row, row === tabbed)));
		this.root.scrollTop = top;
		if (focused) this.nodes().find((node) => node.dataset.key === focused)?.focus();
	}

	private nodes(): HTMLElement[] {
		return [...this.root.querySelectorAll<HTMLElement>('.nav-row')];
	}

	private rowNode(row: TreeRow, tabbed: boolean): HTMLElement {
		const { model, post } = this.app;
		const node = el('div', `nav-row${row.active ? ' active' : ''}`);
		node.dataset.key = row.key;
		node.tabIndex = tabbed ? 0 : -1;
		node.setAttribute('role', 'treeitem');
		node.setAttribute('aria-level', String(row.depth + 1));
		node.setAttribute('aria-selected', String(row.active));
		node.style.paddingLeft = `${4 + row.depth * 14}px`;
		if (row.title) node.title = row.title;
		const twisty = node.appendChild(el('span', `twisty${row.fold?.open ? ' open' : ''}`));
		if (row.fold) {
			const { id, open } = row.fold;
			twisty.innerHTML = icon('chevron');
			node.setAttribute('aria-expanded', String(open));
			twisty.addEventListener('click', (event) => {
				event.stopPropagation();
				model.toggleTree(id);
			});
		}
		const machine = machineOf(row.bank);
		if (machine) node.append(machinePicture(machine));
		else if (row.icon) node.insertAdjacentHTML('beforeend', icon(row.icon));
		node.append(el('span', 'name', row.label));
		const { insert, saved } = row;
		if (insert) node.append(button('insert', `Put ${insert} at the cursor`, () => post({ type: 'insertText', text: insert })));
		if (row.count !== undefined) node.append(el('span', 'count', String(row.count)));
		// A click on the place that is shown says "yes, this one".
		node.addEventListener('click', () => row.active || model.go(row.to));
		if (saved)
			node.addEventListener('contextmenu', (event) => {
				event.preventDefault();
				showMenu(event.clientX, event.clientY, [{ label: `Delete "${saved}"`, run: () => post({ type: 'deleteSearch', name: saved }) }]);
			});
		return node;
	}

	private key(event: KeyboardEvent): void {
		const nodes = this.nodes();
		const at = nodes.findIndex((node) => node === document.activeElement);
		const node = nodes[at];
		if (!node || event.ctrlKey || event.metaKey || event.altKey) return;
		const fold = node.getAttribute('aria-expanded');
		const press = (selector: string) => node.querySelector<HTMLElement>(selector)?.click();
		const run = {
			ArrowDown: () => nodes[at + 1]?.focus(),
			ArrowUp: () => nodes[at - 1]?.focus(),
			ArrowRight: () => (fold === 'false' ? press('.twisty') : this.app.list.root.focus()),
			ArrowLeft: () => fold === 'true' && press('.twisty'),
			Enter: () => node.click(),
			' ': () => node.click(),
		}[event.key];
		if (!run) return;
		event.preventDefault();
		run();
	}
}
