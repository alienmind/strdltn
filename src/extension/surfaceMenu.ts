// Behind the + and the Swap button of a control surface: the lists come from the Browser and from the Rack of the part in
// front, and a choice is written as the Browser, the Clips view and the Rack write it, each as one undo step.
import type { Song } from '#host';
import { addLine, addPart, swapSound } from '../shared/addPart';
import type { PartEdit } from '../shared/partMove';
import { type CatalogItem, soundCode } from '../shared/catalog';
import { readClipSource } from '../shared/clip';
import { type AddChoice, type AddEntry, addTree, devices, songTree, swapTree, variationTree } from '../shared/controlSurface/addTree';
import { lengthTree, scaleTree } from '../shared/controlSurface/setupTree';
import { DEFAULT_SCALE } from '../shared/controlSurface/notePads';
import { readSongScale, songScaleEdits } from '../shared/songScale';
import { type MenuDeps, MenuHand } from '../shared/controlSurface/menuHand';
import { readChains } from '../shared/chains';
import { songParts } from '../shared/songParts';
import type { Parts } from './parts';

type Deps = Pick<Parts, 'arrangement' | 'browser' | 'mixer' | 'rack' | 'surfaceDevices'>;
/** How many choices Recent keeps. */
const KEPT = 16;
/** The color of the star in the Browser. */
const STAR = 1;

type Added = Extract<AddChoice, { type: 'part' | 'line' | 'effect' }>;

const nameOf = (choice: Added, items: readonly CatalogItem[]): AddEntry => {
	if (choice.type === 'effect') return { label: choice.kind, choice };
	if (choice.type === 'line') return { label: items.find(({ id }) => id === choice.item)?.label ?? choice.item, choice };
	const { part } = choice;
	if (part.kind === 'audio') return { label: 'Audio', choice };
	return { label: (part.kind === 'drums' ? part.bank : part.sound) ?? 'Strudel drums', choice };
};

class SurfaceMenuHost implements MenuDeps {
	private recent: AddEntry[] = [];

	constructor(
		private readonly p: Deps,
		readonly say: (text: string) => void,
	) {}

	tree: MenuDeps['tree'] = (which) => {
		if (which === 'sets') return { title: 'Songs', entries: songTree(this.p.browser.all()) };
		const song = this.p.mixer.front();
		if (!song) return { refused: 'open a song first' };
		if (which === 'length') return { title: 'Length of a new clip', entries: lengthTree(this.p.surfaceDevices.newBars) };
		if (which === 'scale') return { title: 'Scale', entries: scaleTree(readSongScale(song.text)?.value ?? DEFAULT_SCALE, this.p.surfaceDevices.chromatic) };
		const items = this.p.browser.all();
		const part = this.p.surfaceDevices.addable;
		if (which === 'add') {
			const marks = this.p.browser.userIndex().items;
			const favorites = new Set(Object.keys(marks).filter((id) => marks[id]?.colors?.includes(STAR)));
			return { title: 'Add', entries: addTree({ items, favorites, recent: this.recent, ...(part ? { part } : {}) }) };
		}
		const other = this.p.surfaceDevices.swappable;
		if (part && other && 'card' in other) return { title: `In place of ${other.title}`, entries: devices(part.addable) };
		if (other && 'pad' in other) {
			const entries = variationTree(items, other.pad, other.bank);
			return entries.length ? { title: `Samples of ${other.pad}`, entries } : { refused: `there is one sample of ${other.pad} only. Go back from the Drum Rack to swap the whole kit` };
		}
		const source = part && readClipSource(song.text, part.chain);
		if (!part || !source) return { refused: 'pick a part that plays a sound of its own, then press Swap' };
		return { title: `Sound of ${part.name}`, entries: swapTree(items, source.kind) };
	};

	apply: MenuDeps['apply'] = (choice, which) => {
		if (choice.type === 'newSong') return void this.p.browser.newTrack(undefined, false);
		if (choice.type === 'song') return void this.p.browser.handle({ type: 'open', id: choice.item });
		if (choice.type === 'bars') return void (this.p.surfaceDevices.newBars = choice.bars);
		if (choice.type === 'chromatic') return void (this.p.surfaceDevices.chromatic = choice.on);
		const song = this.p.mixer.front();
		if (!song) return;
		if (choice.type === 'scale') return this.scale(song, choice.value);
		if (which === 'swap') return this.swap(song, choice);
		if (choice.type !== 'part' && choice.type !== 'line' && choice.type !== 'effect') return;
		const entry = nameOf(choice, this.p.browser.all());
		this.recent = [entry, ...this.recent.filter(({ label }) => label !== entry.label)].slice(0, KEPT);
		if (choice.type === 'effect') return this.effect(choice.kind);
		const make = choice.type === 'part' ? (text: string) => addPart(text, choice.part) : this.line(choice.item);
		if (make) void this.add(song, make);
	};

	preview: MenuDeps['preview'] = (id) => void this.p.browser.handle({ type: 'play', id });

	private line(id: string): ((text: string) => PartEdit) | undefined {
		const item = this.p.browser.all().find((one) => one.id === id);
		if (!item) return undefined;
		const sound = soundCode(item);
		const text = sound?.code ?? item.insert;
		return text === undefined ? undefined : (song) => addLine(song, { text, ...(sound ? { bare: sound.short ?? sound.name } : {}), ...(sound?.bank ? { bank: sound.bank } : {}) });
	}

	private scale(song: Song, value: string): void {
		void this.p.arrangement.writer.edit(song, 'scale', (text) => {
			const [edit] = songScaleEdits(text, value).edits;
			return edit ? { code: text.slice(0, edit.from) + edit.insert + text.slice(edit.to), order: songParts(text).map((_, column) => column) } : { refused: 'the scale is not written' };
		});
	}

	/** The part that came is the one the hand goes on with. */
	private async add(song: Song, make: (text: string) => PartEdit): Promise<void> {
		const before = songParts(song.text).length;
		await this.p.arrangement.writer.edit(song, 'add', make);
		const came = songParts(song.text).slice(before).at(-1);
		const model = readChains(song.text);
		const chain = came && !('error' in model) ? model.chains[came.chain] : undefined;
		if (came && chain) this.p.surfaceDevices.added(came.chain, chain.name);
	}

	private effect(kind: string): void {
		const part = this.p.surfaceDevices.addable;
		if (!part) return this.say('pick a part first');
		void this.p.rack.handle({ type: 'rackAdd', kind, chain: part.chain });
		this.p.surfaceDevices.show('devices');
	}

	private swap(song: Song, choice: AddChoice): void {
		const other = this.p.surfaceDevices.swappable;
		if (choice.type === 'variation') return this.p.surfaceDevices.swapPad(choice.of, choice.index);
		if (choice.type === 'effect') return other && 'card' in other ? this.p.surfaceDevices.swapCard(other.card, choice.kind) : undefined;
		const part = this.p.surfaceDevices.addable;
		if (part && choice.type === 'part') void this.p.arrangement.writer.edit(song, 'swap', (text) => swapSound(text, part.chain, choice.part));
	}
}

export const surfaceMenu = (p: Deps, say: (text: string) => void): MenuHand => new MenuHand(new SurfaceMenuHost(p, say));
