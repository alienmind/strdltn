// Which strips the Faders view shows, by song: the parts that the last cursor or selection in the song's editor
// touched, in either editor (`chainsInRanges`, as the Rack follows them). None touched shows the Master alone. A part is
// kept by its name and place, so a part added above does not change which strip shows. View state, kept in memory:
// it never goes into the song. See "Faders" in doc/ARCHITECTURE.md.
import { type Disposable, Signal } from '#host';
import * as vscode from 'vscode';
import { readChains } from '../shared/chains';
import { chainsInRanges, foundChains } from '../shared/selection';
import { lf } from '../shared/sync';
import { onStrudelSelection, type SelectionRanges } from './editorSelection';

type Chosen = { name: string; chain: number }[];

export class FadersSight implements Disposable {
	/** The parts in sight of each song, by its uri. */
	private readonly chosen = new Map<string, Chosen>();
	private readonly changed = new Signal<vscode.TextDocument>();
	/** The parts in sight of a song changed. */
	readonly onChange = this.changed.on;
	private readonly subscription = onStrudelSelection((document, ranges) => this.selectRanges(document, ranges));

	/** The cursors or selections of a song's editor (offsets in its `\n` text) rested. Half typed code keeps the strips. */
	selectRanges(document: vscode.TextDocument, ranges: SelectionRanges): void {
		const model = readChains(lf(document.getText()));
		if ('error' in model) return;
		const next = chainsInRanges(model.chains, ranges).map((chain) => ({ name: model.chains[chain]?.name ?? '', chain }));
		const key = document.uri.toString();
		if (JSON.stringify(next) === JSON.stringify(this.chosen.get(key) ?? [])) return;
		this.chosen.set(key, next);
		this.changed.fire(document);
	}

	/** Part `part` (a name, or a label as `$drums`) of a song alone is in sight, as a cursor in it would put it. */
	selectPart(document: vscode.TextDocument, part: string): void {
		const model = readChains(lf(document.getText()));
		const chain = 'error' in model ? undefined : model.chains.find((c) => c.name === part || c.label === part);
		if (chain) this.selectRanges(document, [{ from: chain.from, to: chain.from }]);
	}

	/** The indices of the parts in sight among `chains`, the song as last read: none for the Master alone. */
	of(document: vscode.TextDocument, chains: readonly { name: string }[]): number[] {
		return foundChains(this.chosen.get(document.uri.toString()) ?? [], chains);
	}

	dispose(): void {
		this.subscription.dispose();
		this.changed.dispose();
	}
}
