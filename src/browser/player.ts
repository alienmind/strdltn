// The foot of the Browser: the picked row, with Play or Stop, its waveform, the one large button that puts it in the
// song, and the star. "More" opens the details over the list (details.ts).
import { colorsOf } from '../shared/catalog.ts';
import { iconOf, sourceOf, variationLabel, wordOf } from '../shared/rowText.ts';
import { FAVORITES } from '../shared/places.ts';
import { el } from '../ui/dom.ts';
import { type App, type ItemRow, rowKey, variationOf } from './app.ts';
import { button } from './button.ts';
import { icon } from './icons.ts';
import { mainAction } from './itemMenu.ts';
import { sampleOf } from './listening.ts';
import { mountSmallWaveform } from './waveform.ts';

export class Player {
	readonly root = el('div', 'player');
	private readonly transport = el('span', 'player-play');
	private stopWave: (() => void) | undefined;
	private waveKey: string | undefined;
	private readonly wave = el('div', 'player-wave');

	constructor(
		private readonly app: App,
		private readonly hooks: { detailsOpen(): boolean; toggleDetails(): void },
	) {
		this.root.setAttribute('role', 'group');
		this.root.setAttribute('aria-label', 'The picked sound');
	}

	private get row(): ItemRow | undefined {
		const { row } = this.app.list;
		return row && row.type !== 'place' ? row : undefined;
	}

	draw(): void {
		const { row } = this;
		this.root.hidden = !row;
		if (!row) return this.dropWave();
		const { model, post } = this.app;
		const { item } = row;
		const key = rowKey(row);
		const open = this.hooks.detailsOpen();
		const starred = colorsOf(item, model.user).includes(FAVORITES);
		const favorites = model.user.colorNames[FAVORITES - 1] ?? 'Favorites';
		const star = button(starred ? 'starOn' : 'star', starred ? `Take out of ${favorites} (key 1)` : `Put in ${favorites} (key 1)`, () => post({ type: 'color', ids: [item.id], color: FAVORITES, on: !starred }), `icon-button star${starred ? ' on' : ''}`);
		star.setAttribute('aria-pressed', String(starred));
		const main = mainAction(item);
		const add = el('button', 'player-add');
		add.innerHTML = `${icon(main.icon)}<span>${main.label}</span>`;
		add.title = main.title;
		add.addEventListener('click', () => post(main.message(variationOf(row))));
		const more = button('chevron', open ? 'Hide the details' : 'Show the details', () => this.hooks.toggleDetails(), `icon-button player-more${open ? ' open' : ''}`);
		more.setAttribute('aria-expanded', String(open));
		// The details have the large waveform with its handles.
		const url = open ? undefined : sampleOf(row, variationOf(row));
		this.showWave(key, url);
		this.root.replaceChildren(this.transport, this.title(row), ...(url ? [this.wave] : []), star, more, add);
		this.drawPlaying();
	}

	private title(row: ItemRow): HTMLElement {
		const { item } = row;
		const box = el('div', 'player-title');
		const name = box.appendChild(el('div', 'player-name'));
		name.innerHTML = icon(iconOf(item));
		name.append(el('span', '', [row.type === 'variation' ? variationLabel(item, row.index) : item.label, wordOf(item)].filter(Boolean).join(' ')));
		const about = item.description?.split('\n')[0] || sourceOf(item, { ...this.app.model.filter, group: undefined });
		// Code is not heard before it is in the song.
		const silent = item.kind === 'snippet' ? 'Enter adds it. ' : '';
		box.append(el('div', 'player-sub', `${silent}${about}`));
		box.addEventListener('click', () => this.hooks.toggleDetails());
		return box;
	}

	/** Play, or Stop on the row that is heard. */
	drawPlaying(): void {
		const { row } = this;
		const { sound } = this.app;
		if (!row?.item.sound || row.item.externalUrl) return this.transport.replaceChildren();
		const playing = sound.key === rowKey(row);
		this.transport.replaceChildren(button(playing ? 'stop' : 'play', playing ? 'Stop (Space)' : 'Play (Space)', () => sound.toggle(row), `icon-button${playing ? ' playing' : ''}`));
	}

	private showWave(key: string, url: string | undefined): void {
		const wanted = url ? key : undefined;
		if (wanted === this.waveKey) return;
		this.dropWave();
		this.waveKey = wanted;
		if (url) this.stopWave = mountSmallWaveform(this.wave, url, () => this.row && this.app.sound.play(this.row));
	}

	private dropWave(): void {
		this.stopWave?.();
		this.stopWave = this.waveKey = undefined;
		this.wave.replaceChildren();
	}
}
