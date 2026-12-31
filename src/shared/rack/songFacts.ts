// What a part's Rack takes from the whole song rather than from the part: the tempo its pictures run at, the other parts
// on its orbit, and each part's MIDI out and in. The host reads them once per refresh (src/extension/rack.ts).
//
// To change the behavior, add a case to songFacts.test.ts first.
import { songSections } from '../arrangement.ts';
import type { MixerChain } from '../chains.ts';
import { type ArrangementSection, parseArrangement } from '../controls.ts';
import type { RackMidi } from '../devices.ts';
import { readMidiIn } from '../midiIn.ts';
import { readMidiRoutes } from '../midiRoutes.ts';
import type { Tempo } from '../tempo.ts';

/** Strudel's cycles a second when a song sets none. */
export const DEFAULT_CPS = 0.5;

/**
 * The cycles a second the Rack's pictures run at: the song's `setcpm`/`setcps` when it is a plain number, else the
 * engine's clock when it has played, else Strudel's default.
 */
export function rackCps(tempo: Tempo | undefined, clock: number | undefined): number {
	if (tempo?.bpm && tempo.bpm > 0) return tempo.bpm / 240;
	return clock && clock > 0 ? clock : DEFAULT_CPS;
}

/** The names of the other parts that play on the orbit of part `chain`, in the order of the song. Empty when its orbit is not a literal. */
export function orbitPeers(chains: readonly MixerChain[], chain: number): string[] {
	const orbit = chains[chain]?.orbit;
	if (orbit === undefined) return [];
	return chains.flatMap((other, index) => (index !== chain && other.orbit === orbit && !other.bare ? [other.name] : []));
}

/** The song's sections, for the curve window. */
export const sectionsOf = (text: string): ArrangementSection[] => songSections(parseArrangement(text).sections);

/** The MIDI out (port and channel) and in of each of `chains`, as the code writes them. */
export function partMidi(text: string, chains: readonly number[]): Map<number, Pick<RackMidi, 'out' | 'in'>> {
	const routes = readMidiRoutes(text) ?? [];
	return new Map(
		chains.map((chain) => {
			const route = routes.find((r) => r.chain === chain);
			const out = route?.port !== undefined ? { port: route.port, channel: route.channel ?? 1 } : undefined;
			const input = readMidiIn(text, chain);
			return [chain, { ...(out ? { out } : {}), ...(input !== undefined ? { in: input } : {}) }] as const;
		}),
	);
}
