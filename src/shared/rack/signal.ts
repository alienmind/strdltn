// A knob whose argument is one of Strudel's continuous signals (`sine.range(300, 3000)`, `perlin`,
// `saw.slow(4).rangex(200, 4000)`, `rand.segment(8)`): what it is, so the knob can draw the range on its arc and a dot
// at the value now. The waves are the LFO drawer's (lfoShape.ts); this reads the forms a hand writes, which the
// drawer's own form (`/*lfo ...*/` after it) is one of.
//
// To change the behavior, add a case to signal.test.ts first.
import { LFO_SHAPES, type Lfo, type LfoShape, shapeAt } from '../lfoShape.ts';

export interface KnobSignal extends Lfo {
	/** `rangex`: the range on an exponential scale, as a frequency. */
	exp: boolean;
	/** `segment(n)`: held at n values per cycle; 0 when it runs smooth. */
	segments: number;
	/** `sine2`, `saw2`...: from -1 to 1 before the range, not from 0. */
	bipolar: boolean;
	/** A part of a turn ahead: `cosine` is a sine a quarter ahead. */
	offset: number;
}

const NUMBER = String.raw`\s*(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*`;
const HEAD = new RegExp(String.raw`^(${LFO_SHAPES.join('|')}|cosine)(2?)`);
const ONE = new RegExp(String.raw`^\.(slow|fast|segment|seg)\(${NUMBER}\)`);
const TWO = new RegExp(String.raw`^\.(range|rangex)\(${NUMBER},${NUMBER}\)`);

/** The signal `text` writes, or undefined for anything else (a pattern, a signal with a call this does not know). */
export function readSignal(text: string): KnobSignal | undefined {
	const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, '');
	const head = HEAD.exec(code);
	if (!head) return undefined;
	const signal: KnobSignal = {
		shape: (head[1] === 'cosine' ? 'sine' : head[1]) as LfoShape,
		period: 1,
		min: 0,
		max: 1,
		exp: false,
		segments: 0,
		bipolar: head[2] === '2',
		offset: head[1] === 'cosine' ? 0.25 : 0,
	};
	let rest = code.slice(head[0].length);
	while (rest) {
		const one = ONE.exec(rest);
		const two = one ? undefined : TWO.exec(rest);
		if (one) {
			const n = Number(one[2]);
			if (!(n > 0)) return undefined;
			if (one[1] === 'slow') signal.period *= n;
			else if (one[1] === 'fast') signal.period /= n;
			else signal.segments = Math.round(n);
		} else if (two) {
			signal.min = Number(two[2]);
			signal.max = Number(two[3]);
			signal.exp = two[1] === 'rangex';
		} else return undefined;
		rest = rest.slice((one ?? two)![0].length);
	}
	return signal;
}

/** The value of the signal at a cycle of the song, as its range maps it. */
export function signalAt(signal: KnobSignal, cycle: number): number {
	const at = signal.segments > 0 ? Math.floor(cycle * signal.segments) / signal.segments : cycle;
	const raw = shapeAt(signal.shape, at / (signal.period > 0 ? signal.period : 1) + signal.offset);
	return mapped(signal, signal.bipolar ? raw * 2 - 1 : raw);
}

/** The lowest and the highest value the signal reaches. */
export function signalBounds(signal: KnobSignal): [number, number] {
	const ends = [mapped(signal, signal.bipolar ? -1 : 0), mapped(signal, 1)];
	return [Math.min(...ends), Math.max(...ends)];
}

function mapped(signal: KnobSignal, u: number): number {
	if (signal.exp && signal.min > 0 && signal.max > 0) return signal.min * (signal.max / signal.min) ** u;
	return signal.min + (signal.max - signal.min) * u;
}

/** A short name for the knob: `~ sine/4`. */
export function signalName(signal: KnobSignal): string {
	const name = `${signal.offset ? 'cosine' : signal.shape}${signal.bipolar ? '2' : ''}`;
	if (Math.abs(signal.period - 1) < 1e-9) return `~ ${name}`;
	return signal.period > 1 ? `~ ${name}/${Number(signal.period.toFixed(2))}` : `~ ${name}*${Number((1 / signal.period).toFixed(2))}`;
}
