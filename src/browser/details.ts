// All about the picked row, over the lower half of the list: what it does and its code first, then the waveform with
// its trim, the picture, the tags and the colors.
import { type CatalogItem, COLOR_COUNT, colorsOf, soundCode, tagsOf } from '../shared/catalog.ts';
import { machineOf } from '../shared/rack/machines.ts';
import { el } from '../ui/dom.ts';
import { machinePicture, machineTitle } from '../ui/machinePicture.ts';
import { type App, type ItemRow, rowKey, variationOf } from './app.ts';
import { categoryLabel } from './filterPop.ts';
import { deviceEntries } from './itemMenu.ts';
import { sampleOf } from './listening.ts';
import { dragEnded, dragItem } from './rowView.ts';
import { mountWaveform, type TrimRange, trimSuffix } from './waveform.ts';

const LINES = 30;
/** Fields that the details show in another place, or that are the tags. */
const TOLD = ['details', 'tags', 'category'];

export class Details {
	readonly root = el('div', 'details');
	private stopWave: (() => void) | undefined;

	constructor(
		private readonly app: App,
		private readonly editTags: () => void,
	) {
		this.root.tabIndex = -1;
		this.root.setAttribute('role', 'region');
		this.root.setAttribute('aria-label', 'Details');
	}

	draw(open: boolean): void {
		this.stopWave?.();
		this.stopWave = undefined;
		this.root.replaceChildren();
		const { row } = this.app.list;
		this.root.hidden = !open || !row || row.type === 'place';
		if (this.root.hidden || !row || row.type === 'place') return;
		const { item } = row;
		if (item.description) this.root.append(el('p', '', item.description));
		if (item.code) this.root.append(codeOf(item.code));
		const url = sampleOf(row, variationOf(row));
		if (url) this.stopWave = this.waveform(row, url);
		if (item.image) this.root.append(picture(item));
		const machine = machineOf(item.bank);
		if (machine) this.root.append(machineOfSound(machine));
		const fields = (item.fields ?? []).filter((field) => !TOLD.includes(field.name));
		if (fields.length) this.root.append(tableOf(fields));
		this.root.append(el('div', 'sub', [categoryLabel(item.category), item.groupLabel ?? item.group, item.count ? `${item.count} variations` : '', item.path ?? ''].filter(Boolean).join(' - ')));
		this.device(item);
		this.tags(item);
	}

	private waveform(row: ItemRow, url: string): () => void {
		const { sound, post } = this.app;
		const { item } = row;
		const key = rowKey(row);
		const index = variationOf(row);
		const code = (trim: TrimRange) => `${soundCode(item, index)?.code ?? `s("${item.label}")`}${trimSuffix(trim)}`;
		return mountWaveform(this.root, {
			url,
			trim: sound.trimOf(key),
			onTrimChange: (next) => sound.setTrim(key, next),
			onPlay: (trim) => {
				sound.setTrim(key, trim);
				sound.play(row);
			},
			onInsertTrimmed: (trim) => post({ type: 'insertText', text: code(trim) }),
			onDragTrimmed: (event, trim) => dragItem(event, item, index, code(trim), post, trimSuffix(trim) || undefined),
			onDragEnd: (event) => dragEnded(event, post),
		});
	}

	/** What a firmware or a plugin can do besides its main button. */
	private device(item: CatalogItem): void {
		const entries = deviceEntries(this.app, item);
		if (!entries.length) return;
		const box = this.root.appendChild(el('div', 'tags'));
		for (const { label, run } of entries) box.appendChild(el('button', 'chip', label)).addEventListener('click', run);
	}

	/** The tags, which filter by a click, and the colors, which put the picked rows in or take them out. */
	private tags(item: CatalogItem): void {
		const { model } = this.app;
		const box = this.root.appendChild(el('div', 'tags'));
		for (const tag of tagsOf(item, model.user)) {
			const on = model.filter.chips.includes(tag);
			const chip = box.appendChild(el('button', `chip${on ? ' on' : ''}`, tag.replace('/', ': ')));
			chip.title = 'Filter by this tag';
			chip.addEventListener('click', () => model.toggleChip(tag, true));
		}
		const edit = box.appendChild(el('button', 'chip more', 'Edit tags...'));
		edit.addEventListener('click', this.editTags);
		this.root.append(colorDots(this.app));
	}
}

/** One dot per color for the picked rows: a click puts them in, or takes them out when all are in. */
export function colorDots({ model, list, post }: App, done?: () => void): HTMLElement {
	const targets = list.items();
	const line = el('div', 'collect');
	for (let color = 1; color <= COLOR_COUNT; color++) {
		const on = targets.length > 0 && targets.every((item) => colorsOf(item, model.user).includes(color));
		const dot = line.appendChild(el('button', `dot${on ? ' active' : ''}`));
		dot.style.background = `var(--c${color})`;
		dot.title = `${on ? 'Take out of' : 'Put in'} "${model.user.colorNames[color - 1]}" (key ${color})`;
		dot.setAttribute('aria-label', dot.title);
		dot.setAttribute('aria-pressed', String(on));
		dot.addEventListener('click', () => {
			post({ type: 'color', ids: targets.map((item) => item.id), color, on: !on });
			done?.();
		});
	}
	return line;
}

function codeOf(code: string): HTMLElement {
	const lines = code.split('\n');
	return el('pre', '', lines.length > LINES ? `${lines.slice(0, LINES).join('\n')}\n// ... ${lines.length - LINES} more lines` : code);
}

/** The machine a drum sound comes from, with its name. */
function machineOfSound(machine: NonNullable<ReturnType<typeof machineOf>>): HTMLElement {
	const box = el('figure', 'machine');
	box.append(machinePicture(machine), el('figcaption', '', machineTitle(machine)));
	return box;
}

function picture(item: CatalogItem): HTMLElement {
	const image = el('img', 'picture');
	image.src = item.image ?? '';
	image.alt = `The screen of ${item.label}`;
	return image;
}

function tableOf(fields: { name: string; value: string }[]): HTMLElement {
	const table = el('table');
	for (const { name, value } of fields) table.appendChild(el('tr')).append(el('td', '', name), valueOf(value));
	return table;
}

/** An address is a link; on the web page it opens beside the song, not over it. */
function valueOf(value: string): HTMLElement {
	if (!/^https:\/\/\S+$/.test(value)) return el('td', '', value);
	const cell = el('td');
	cell.append(Object.assign(document.createElement('a'), { href: value, target: '_blank', rel: 'noopener noreferrer', textContent: value.replace(/^https:\/\//, '') }));
	return cell;
}
