// The knobs of a Rack a modulator (`.lfo()`, `.env()`, `.bmod()`) can be mapped to, and the name its `control` key
// takes for each: what the Map button of a modulator lights, as the one of Live's LFO does.
//
// To change the behavior, add a case to mapTargets.test.ts first.
import type { RackCard, RackParam } from './types.ts';

/**
 * The controls superdough can move while a note sounds, as the calls of the Rack are named (`CONTROL_TARGETS` in its
 * superdoughdata.mjs, 1.3.0). An envelope's times are not among them: they are fixed when the note starts.
 */
const MOVABLE: ReadonlySet<string> = new Set(
	`stretch gain postgain pan tremolo tremolosync tremolodepth tremoloskew tremolophase
	lpf lpq lprate lpsync lpdepth lpskew hpf hpq hprate hpsync hpdepth hpskew bpf bpq bprate bpsync bpdepth bpskew
	coarse crush shape shapevol distort distortvol compressor compressorRatio compressorKnee compressorAttack compressorRelease
	phaser phaserdepth phasercenter phasersweep delay delaytime delayfeedback delaysync dry room djf busgain
	s note freq detune spread wt warp wtrate wtsync wtdepth wtskew warprate warpsync warpdepth warpskew pw pwrate pwsweep
	fmi fmi2 fmi3 fmi4 fmi5 fmi6 fmi7 fmi8 fmh fmh2 fmh3 fmh4 fmh5 fmh6 fmh7 fmh8 vib vibmod transient`.split(/\s+/),
);

/** The Rack's own names for a knob that the code calls something else. */
const NAMES: Readonly<Record<string, string>> = { dist: 'distort', distvol: 'distortvol' };

export const isMapTarget = (name: string): boolean => MOVABLE.has(name);

/** The name that maps a modulator to `param`. Only what the code writes: superdough makes no node for a call that is not there. */
export function mapTarget(card: Pick<RackCard, 'bypassed'>, param: Pick<RackParam, 'name' | 'kind'>): string | undefined {
	if (card.bypassed || param.kind === 'missing') return undefined;
	const [call = '', index = '0'] = param.name.split('#');
	const name = NAMES[call] ?? call;
	return index === '0' && MOVABLE.has(name) ? name : undefined;
}

/** What a press on the device itself maps to: its first knob that can be moved. */
export function deviceTarget(card: Pick<RackCard, 'bypassed' | 'params'>): string | undefined {
	for (const param of card.params) {
		const target = mapTarget(card, param);
		if (target) return target;
	}
	return undefined;
}
