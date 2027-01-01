// Which parts the Devices and the Faders show (src/shared/partChoice.ts): each view has its own choice, made from a list
// behind a button of its title or, on a phone, the last step of the place line. Kept in memory: it is view state, never in the song.
import { actions, type Choice, type Disposable, notices, Signal, type Song, views } from '#host';
import { readChains } from '../shared/chains';
import { isPartsMode, type PartChoice, PARTS_MODES, type PartsMode, type PartsView, shownParts } from '../shared/partChoice';
import type { Parts } from './parts';

const VIEWS: Record<PartsView, string> = { devices: 'Devices', mixer: 'Faders' };

export class PartsShown {
	private readonly modes: Record<PartsView, PartsMode> = { devices: 'chosen', mixer: 'chosen' };
	private readonly changed = new Signal<PartsView>();
	/** A view shows other parts, by its choice or because the song went on. */
	readonly onChange = this.changed.on;
	private playing: { song: Song; chains: number[] | undefined } | undefined;
	private cycle: number | undefined;

	/** `read`: what plays in the song in front at `cycle` (undefined: it is stopped). `want`: the parts are sampled. */
	constructor(private readonly deps: { read(song: Song, cycle: number | undefined): number[] | undefined; want(on: boolean): void }) {}

	mode(view: PartsView): PartsMode {
		return this.modes[view];
	}

	set(view: PartsView, mode: PartsMode): void {
		if (this.modes[view] === mode) return;
		this.modes[view] = mode;
		this.playing = undefined;
		this.deps.want(this.follows);
		this.changed.fire(view);
	}

	/** The parts a view shows, or undefined where the cursor chooses. */
	of(view: PartsView, song: Song, count: number): number[] | undefined {
		const all = () => Array.from({ length: count }, (_, chain) => chain);
		const mode = this.modes[view];
		if (mode === 'chosen') return undefined;
		if (mode === 'shared') return [];
		if (mode === 'all') return all();
		if (this.playing?.song !== song) this.playing = { song, chains: this.deps.read(song, this.cycle) };
		return this.playing.chains?.filter((chain) => chain < count) ?? all();
	}

	/** The song in front is at `cycle`, stopped, or was sampled again. The views change only with the parts that play. */
	follow(song: Song, cycle: number | undefined): void {
		this.cycle = cycle;
		if (!this.follows) return;
		const chains = this.deps.read(song, cycle);
		if (this.playing?.song === song && String(this.playing.chains) === String(chains)) return;
		this.playing = { song, chains };
		for (const view of ['devices', 'mixer'] as const) if (this.modes[view] === 'playing') this.changed.fire(view);
	}

	private get follows(): boolean {
		return Object.values(this.modes).includes('playing');
	}
}

export function makePartsShown(p: Parts): PartsShown {
	return new PartsShown({
		read: (song, cycle) => p.arrangement.playingChains(song, cycle),
		want: (on) => p.arrangement.setSampled(on),
	});
}

export function setupPartChoice(p: Parts): Disposable[] {
	return [
		p.partsShown.onChange((view) => (view === 'devices' ? p.rack.refresh() : p.mixer.sendSight())),
		actions.register('strdltn.devices.parts', () => pickParts(p, 'devices')),
		actions.register('strdltn.mixer.parts', () => pickParts(p, 'mixer')),
		actions.register('strdltn.parts.mode', (view: PartsView, mode: unknown) => void (isPartsMode(mode) && p.partsShown.set(view, mode))),
	];
}

/** Every part, those that play, or one by its name. */
async function pickParts(p: Parts, view: PartsView): Promise<void> {
	const { mode, parts } = list(p, view);
	const now = (on: boolean) => (on ? { description: 'shown now' } : {});
	const picked = await notices.pick<Choice & { run?: () => void }>(
		[
			...PARTS_MODES.filter(({ only }) => !only || only === view).map((one) => ({ label: one.label, detail: one.detail, ...now(one.mode === mode), run: () => p.partsShown.set(view, one.mode) })),
			...(parts.length ? [{ label: 'Parts', heading: true }] : []),
			...parts.map(({ name, shown }, chain) => ({ label: name, ...now(mode === 'chosen' && shown), run: () => choosePart(p, view, chain) })),
		],
		{ title: 'Parts', hint: `The parts the ${VIEWS[view]} show` },
	);
	picked?.run?.();
}

/** Says beside the name of a view which parts it shows. */
export function tellParts(p: Parts, view: PartsView): void {
	views.describe(`strdltn.${view}`, shownParts(list(p, view)));
}

export function choosePart(p: Pick<Parts, 'fadersSight' | 'mixer' | 'partsShown' | 'rack'>, view: PartsView, chain: number): void {
	const song = p.mixer.front();
	const model = song && readChains(song.text);
	const part = model && !('error' in model) ? model.chains[chain] : undefined;
	if (!song || !part) return;
	if (view === 'devices') p.rack.select(song, chain);
	else p.fadersSight.selectRanges(song, [{ from: part.from, to: part.from }]);
	p.partsShown.set(view, 'chosen');
}

/** A part was clicked in the Session: the Devices show it, unless they show several parts by choice. */
export function followPart(p: Parts, chain: number): void {
	if (['chosen', 'shared'].includes(p.partsShown.mode('devices'))) choosePart(p, 'devices', chain);
}

/** The Devices of part `chain`, in sight. */
export async function showDevices(p: Parts, chain: number): Promise<void> {
	choosePart(p, 'devices', chain);
	if (p.devices.place.floating) await p.devices.place.reveal();
	else await views.reveal('strdltn.devices');
}

function list(p: Parts, view: PartsView): PartChoice {
	const mode = p.partsShown.mode(view);
	const song = p.mixer.front();
	const model = song && readChains(song.text);
	if (!model || 'error' in model) return { mode, parts: [] };
	const shown = view === 'devices' ? p.rack.shownChains() : p.mixer.current().sight;
	return { mode, parts: model.chains.map(({ name }, chain) => ({ name, shown: shown.includes(chain) })) };
}
