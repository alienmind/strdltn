// Which strips the Faders view shows, by song: the parts that the last cursor or selection in the song's editor
// touched, in either editor (`chainsInRanges`, as the Rack follows them). A song whose parts were not touched yet shows
// every strip, and a cursor on a line that is no part keeps what shows. A part is
// kept by its name and place, so a part added above does not change which strip shows. View state, kept in memory:
// it never goes into the song. See "Faders" in doc/ARCHITECTURE.md.
import { type Disposable, Signal, type Song } from '#host';
import { readChains } from '../shared/chains';
import { chainsInRanges, foundChains } from '../shared/selection';
import { onStrudelSelection, type SelectionRanges } from './editorSelection';

type Chosen = { name: string; chain: number }[];

export class FadersSight implements Disposable {
	/** The parts in sight of each song, by its uri. */
	private readonly chosen = new Map<string, Chosen>();
	private readonly changed = new Signal<Song>();
	/** The parts in sight of a song changed. */
	readonly onChange = this.changed.on;
	private readonly subscription = onStrudelSelection((document, ranges) => this.selectRanges(document, ranges));

	/** The cursors or selections of a song's editor (offsets in its `\n` text) rested. Half typed code keeps the strips. */
	selectRanges(document: Song, ranges: SelectionRanges): void {
		const model = readChains(document.text);
		if ('error' in model) return;
		const next = chainsInRanges(model.chains, ranges).map((chain) => ({ name: model.chains[chain]?.name ?? '', chain }));
		if (!next.length) return;
		const key = document.key;
		if (JSON.stringify(next) === JSON.stringify(this.chosen.get(key) ?? [])) return;
		this.chosen.set(key, next);
		this.changed.fire(document);
	}

	/** Part `part` (a name, or a label as `$drums`) of a song alone is in sight, as a cursor in it would put it. */
	selectPart(document: Song, part: string): void {
		const model = readChains(document.text);
		const chain = 'error' in model ? undefined : model.chains.find((c) => c.name === part || c.label === part);
		if (chain) this.selectRanges(document, [{ from: chain.from, to: chain.from }]);
	}

	/** The indices of the parts in sight among `chains`, the song as last read. */
	of(document: Song, chains: readonly { name: string }[]): number[] {
		const chosen = this.chosen.get(document.key);
		return chosen ? foundChains(chosen, chains) : chains.map((_, chain) => chain);
	}

	dispose(): void {
		this.subscription.dispose();
		this.changed.dispose();
	}
}
