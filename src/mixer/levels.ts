// The levels the engine reports while the song plays, on the strips: each part's meter, its activity LED, a pulse on
// its duck cables and its pump scope; with no report for half a second (stopped) everything goes flat.
import type { MixerModel } from '../shared/chains.ts';
import type { ScopeFrame } from '../shared/protocol.ts';
import type { CableLayer } from './cables.ts';
import type { Meters } from './meters.ts';
import type { PumpScopes } from './scopes.ts';

/** The strip of a chain by the label its notes carry: `$kick`, `$#1` for the second `$:`, empty for a bare song. */
export function chainOfLabel(model: MixerModel | undefined, label: string): number {
	if (!model) return -1;
	const anonymous = /^\$#(\d+)$/.exec(label);
	if (anonymous) return model.chains.map((chain, index) => (chain.label === '$' ? index : -1)).filter((index) => index >= 0)[Number(anonymous[1])] ?? -1;
	return model.chains.findIndex((chain) => chain.label === label);
}

export interface LevelParts {
	strips: HTMLElement;
	meters: Meters;
	cables: CableLayer;
	pumpScopes: PumpScopes;
	model(): MixerModel | undefined;
}

export class StripLevels {
	private idle: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly parts: LevelParts) {}

	/** Each chain's level goes to its meter, its activity LED, its duck cables and its scope. */
	draw(frames: ScopeFrame[]): void {
		const { strips, meters, cables, pumpScopes } = this.parts;
		const model = this.parts.model();
		if (!model) return;
		meters.feed(frames);
		for (const frame of frames) {
			if (frame.chain === '@master') continue;
			const chain = chainOfLabel(model, frame.chain);
			if (chain < 0) continue;
			const led = strips.querySelector<HTMLElement>(`.activity-led[data-chain="${chain}"]`);
			if (led) {
				const active = frame.level > 0.05;
				led.classList.toggle('lit', active);
				led.style.opacity = active ? String(Math.min(1, 0.35 + frame.level * 0.85)) : '';
			}
			if (frame.level > 0.2 && model.chains[chain]?.ducks?.length) cables.pulseFrom(chain);
			pumpScopes.push(frame.chain, frame.level);
		}
		// No frames for a while (stopped): the lines go flat.
		clearTimeout(this.idle);
		this.idle = setTimeout(() => this.clear(), 500);
	}

	clear(): void {
		this.parts.pumpScopes.flat();
		this.parts.meters.silence();
		this.parts.strips.querySelectorAll<HTMLElement>('.activity-led').forEach((led) => {
			led.classList.remove('lit');
			led.style.opacity = '';
		});
	}
}
