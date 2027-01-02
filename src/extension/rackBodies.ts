// The functions of a song opened in the Devices: a Rack each with the devices inside, beside the Racks of the parts. Which
// are open is a matter of the view, by song. See "Shared devices" in doc/ARCHITECTURE.md.
import type { Song } from '#host';
import type { FunctionDoc } from '../shared/catalog';
import type { RackView } from '../shared/devices';
import { cardHelp } from '../shared/rack/help';
import { readRack } from '../shared/rack/read';
import type { RackCard } from '../shared/rack/types';
import { bodyChain, type DeclaredFunction, declaredFunctions } from '../shared/songFunctions';

export class RackBodies {
	private readonly opened = new Map<string, Set<string>>();
	private views: RackView[] = [];
	private declared: readonly DeclaredFunction[] = [];

	isOpen(song: Song, name: string): boolean {
		return !!this.opened.get(song.key)?.has(name);
	}

	set(song: Song, name: string, on: boolean): void {
		const open = this.opened.get(song.key) ?? new Set();
		if (on) open.add(name);
		else open.delete(name);
		this.opened.set(song.key, open);
	}

	/** The song was read: the functions it has now. */
	read(song: Song | undefined, signatures: readonly FunctionDoc[]): void {
		this.declared = song ? declaredFunctions(song.text) : [];
		this.views = this.declared.flatMap(({ name, users }, i) => {
			const rack = song && this.isOpen(song, name) ? readRack(song.text, bodyChain(i), signatures) : undefined;
			return song && rack ? [{ ...rack, cards: this.cards(song, rack.cards, signatures), song: song.name, playing: false, body: { name, users } }] : [];
		});
	}

	/** The cards with their help, and those of a function of the song marked as shared. */
	cards(song: Song, cards: readonly RackCard[], signatures: readonly FunctionDoc[]): RackCard[] {
		return cards.map((card) => {
			const own = this.declared.find((one) => one.name === card.kind);
			return { ...card, help: cardHelp(song.text, card, signatures), ...(own ? { own: { name: own.name, users: own.users, inside: !!own.body, open: this.isOpen(song, own.name) } } : {}) };
		});
	}

	racks(playing: boolean, stale: boolean): RackView[] {
		return this.views.map((view) => ({ ...view, playing, ...(stale ? { stale: true } : {}) }));
	}
}
