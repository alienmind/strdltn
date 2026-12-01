// The firmware parts of a song that have no running copy. A copy starts with the first note its part sends, so a part
// that is muted, soloed out, silent so far or not reached by the arrangement has none, and the engine does not report
// it. The Devices view shows such a part as a small box where its panel would be, without starting a copy (a copy costs
// the CPU of a running firmware). See "Parts that have not played" under "Devices" in doc/ARCHITECTURE.md.
import { type MixerChain, readChains } from './chains.ts';

/** A part that names a firmware and has no copy running. */
export interface IdleFirmware {
	song: string;
	/** Index into `readChains(code).chains`. */
	chain: number;
	/** The firmware, lower case: what follows `vibefm1:` or `fm1:`. */
	id: string;
	/** The part's name, as the Faders view writes it. */
	part: string;
	color?: string;
	/** Why it has no copy, as far as the code says: muted, another part soloed, or it has sent no note yet. */
	why: 'muted' | 'soloed out' | 'not active';
}

/** `vibefm1:obervave`, `fm1:felucca`: the firmware a part plays. Not inside a longer word. */
const FIRMWARE = /(?<![A-Za-z0-9_])(?:vibefm1|fm1)\s*:\s*([A-Za-z0-9][A-Za-z0-9._-]*)/i;

/** The firmware part `chain` names, lower case, or undefined. */
export function firmwareOf(code: string, chain: Pick<MixerChain, 'from' | 'to'>): string | undefined {
	return FIRMWARE.exec(code.slice(chain.from, chain.to))?.[1]?.toLowerCase();
}

/**
 * The parts of `code` that name a firmware and are not among `running` (the chains the reported copies belong to, as
 * `deviceChain` matched them).
 */
export function idleFirmware(code: string, song: string, running: readonly number[]): IdleFirmware[] {
	const model = readChains(code);
	if ('error' in model) return [];
	const soloed = model.chains.some((c) => c.solo);
	const out: IdleFirmware[] = [];
	model.chains.forEach((chain, index) => {
		const id = firmwareOf(code, chain);
		if (!id || running.includes(index)) return;
		const why = chain.muted ? 'muted' : soloed && !chain.solo ? 'soloed out' : 'not active';
		out.push({ song, chain: index, id, part: chain.name, ...(chain.color ? { color: chain.color } : {}), why });
	});
	return out;
}
