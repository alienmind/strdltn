// The component library of the Rack's model: every component, and which of them claims a call. A call is claimed by
// its name, by an alias the component declares, or through upstream's reference: when the reference names the call a
// synonym of a claimed one (`cutoff` of `lpf`), or names it with synonyms one of which is claimed (`.distort()` is
// documented with the synonym `dist`, which Distort claims).
import { familyOf, PICTURED } from '../faces.ts';
import type { ComponentCard, RackComponentSpec, Signature } from '../types.ts';
import { adsr } from './adsr.ts';
import { begin } from './begin.ts';
import { bus } from './bus.ts';
import { compressor } from './compressor.ts';
import { delay } from './delay.ts';
import { detune } from './detune.ts';
import { distort } from './distort.ts';
import { duck } from './duck.ts';
import { fmi } from './fmi.ts';
import { lpf } from './lpf.ts';
import { midi } from './midi.ts';
import { penv } from './penv.ts';
import { phaser } from './phaser.ts';
import { room } from './room.ts';
import { shape } from './shape.ts';
import { bytebeat, noise, partials, pw, vib, zzfx } from './source.ts';
import { transient } from './transient.ts';
import { tremolo } from './tremolo.ts';
import { wt } from './wt.ts';

/** In superdough's order, which is also the order `+ Add effect` lists them in. */
export const COMPONENTS: readonly RackComponentSpec[] = [begin, adsr, fmi, detune, penv, wt, pw, vib, noise, partials, bytebeat, zzfx, transient, lpf, shape, distort, tremolo, compressor, phaser, delay, room, duck, bus, midi];

export const COMPONENT_CARDS: readonly ComponentCard[] = COMPONENTS.flatMap((c) => c.cards);

export interface Claim {
	card: ComponentCard;
	/** The call the Rack writes for it: `lpq` for `.resonance()`. */
	param: string;
}

const BY_NAME = new Map<string, Claim>();
for (const card of COMPONENT_CARDS) {
	for (const param of card.calls) BY_NAME.set(param, { card, param });
	for (const [alias, param] of Object.entries(card.aliases ?? {})) BY_NAME.set(alias, { card, param });
}

/** The component card that claims a call, and the call it stands for. */
export function claimOf(name: string, signature: Signature | undefined): Claim | undefined {
	const direct = BY_NAME.get(name);
	// A function with a picture of its own is not a synonym of another's knob: upstream lists `density` (the crackle's) under `fast`.
	if (direct || !signature || PICTURED.has(name) || familyOf(name)) return direct;
	for (const other of [signature.name, ...(signature.synonyms ?? [])]) {
		const claim = BY_NAME.get(other);
		if (claim) return claim;
	}
	return undefined;
}

/** The card of a component by its kind (`lpf`). */
export function componentCard(kind: string): ComponentCard | undefined {
	return COMPONENT_CARDS.find((c) => c.kind === kind);
}
