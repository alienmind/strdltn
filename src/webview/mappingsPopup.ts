// The MIDI mappings of the song as a popup over the page's main view (the code, the Arrangement or the Session), opened
// by MAPPINGS in Music Controls: each knob's CC, the line and code of its slider, and Remove. A CC on two sliders is
// marked: it can be on purpose. Escape, Close or a click outside closes it. Remove asks the host, which posts the rows
// again: they are drawn anew, as the text changed under them.
import type { FromWebview, MappingRow } from '../shared/protocol';
import { el } from '../ui/dom';
import './mappingsPopup.css';

export class MappingsPopup {
	private root?: HTMLElement;
	private readonly onKey = (event: KeyboardEvent) => event.key === 'Escape' && this.close();

	constructor(
		private readonly host: HTMLElement,
		private readonly post: (message: FromWebview) => void,
	) {}

	show(rows: MappingRow[]): void {
		this.close();
		const back = this.host.appendChild(el('div', 'mappings-back'));
		back.addEventListener('click', (event) => event.target === back && this.close());
		const box = back.appendChild(el('div', 'mappings-box'));
		const head = box.appendChild(el('div', 'mappings-head'));
		head.appendChild(el('span', 'mappings-title', 'MIDI mappings'));
		const close = head.appendChild(el('button', 'mappings-close', 'Close'));
		close.addEventListener('click', () => this.close());
		if (!rows.length) box.appendChild(el('div', 'mappings-note', 'No knob is mapped yet: MIDI MAP in the menu of Music Controls maps one.'));
		else box.appendChild(this.table(rows));
		this.root = back;
		document.addEventListener('keydown', this.onKey);
	}

	close(): void {
		this.root?.remove();
		this.root = undefined;
		document.removeEventListener('keydown', this.onKey);
	}

	private table(rows: MappingRow[]): HTMLElement {
		const table = el('table', 'mappings-table');
		const header = table.appendChild(el('tr'));
		for (const name of ['CC', 'Line', 'Code', '']) header.appendChild(el('th', '', name));
		const count = new Map<number, number>();
		for (const row of rows) count.set(row.cc, (count.get(row.cc) ?? 0) + 1);
		for (const row of rows) {
			const line = table.appendChild(el('tr', (count.get(row.cc) ?? 0) > 1 ? 'twice' : ''));
			line.appendChild(el('td', 'cc', String(row.cc))).title = (count.get(row.cc) ?? 0) > 1 ? 'This CC moves more than one slider' : '';
			line.appendChild(el('td', 'line', String(row.line)));
			line.appendChild(el('td', 'code', row.code)).title = row.code;
			const remove = line.appendChild(el('td')).appendChild(el('button', 'mappings-remove', 'Remove'));
			remove.title = `Take .knob(${row.cc}) off this slider`;
			remove.addEventListener('click', () => {
				remove.disabled = true;
				this.post({ type: 'mappingRemove', cc: row.cc, line: row.line });
			});
		}
		return table;
	}
}
