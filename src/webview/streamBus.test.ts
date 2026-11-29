import assert from 'node:assert/strict';
import test from 'node:test';
import { createStreamBus, type OrbitLike, streamFx } from './streamBus.ts';

test('streamFx reads Strudel names and aliases', () => {
	assert.deepEqual(
		{ ...streamFx({ cutoff: 800, resonance: 4, hcutoff: '120', pan: 0.2, gain: 0.6, room: 0.3, sz: 4, delay: 0.25, delayfb: 0.4 }) },
		{
			lpf: 800,
			lpq: 4,
			hpf: 120,
			hpq: undefined,
			pan: 0.2,
			gain: 0.6,
			room: 0.3,
			roomsize: 4,
			roomfade: undefined,
			roomlp: undefined,
			roomdim: undefined,
			delay: 0.25,
			delaytime: undefined,
			delayfeedback: 0.4,
		},
	);
	assert.equal(streamFx({ lpf: 'nope' }).lpf, undefined);
});

/** A fake Web Audio graph: enough to see what the bus schedules and where it connects. */
function fakeContext() {
	const scheduled: [string, number, number][] = [];
	const param = (name: string, value: number) => ({
		value,
		setTargetAtTime(target: number, t: number) {
			scheduled.push([name, target, t]);
			this.value = target;
		},
	});
	let count = 0;
	const node = (kind: string, params: Record<string, number> = {}) => {
		const id = `${kind}${count++}`;
		const out: Record<string, unknown> = { id, links: [] as string[] };
		for (const [name, value] of Object.entries(params)) out[name] = param(`${id}.${name}`, value);
		out.connect = (to: { id: string }) => {
			(out.links as string[]).push(to.id);
			return to;
		};
		out.disconnect = () => undefined;
		return out;
	};
	const ac = {
		sampleRate: 48000,
		currentTime: 0,
		createGain: () => node('gain', { gain: 1 }),
		createBiquadFilter: () => node('filter', { frequency: 350, Q: 1 }),
		createStereoPanner: () => node('pan', { pan: 0 }),
	};
	const reverb = node('reverb');
	const delay = node('delay');
	const sum = node('sum');
	const orbit = { summingNode: sum, getReverb: () => reverb, getDelay: () => delay } as unknown as OrbitLike;
	return { ac: ac as unknown as BaseAudioContext, orbit, scheduled, reverb, delay, sum };
}

test('a note sets the filters, pan, gain and sends at its time, and a missing value goes back to neutral', () => {
	const { ac, orbit, scheduled, sum } = fakeContext();
	const bus = createStreamBus(ac, orbit);
	assert.ok((bus.post as unknown as { links: string[] }).links.includes((sum as unknown as { id: string }).id));
	bus.apply(1.5, { lpf: 600, pan: 1, gain: 0.5, room: 0.4, delay: 0.2 }, 0.5);
	const at = (suffix: string) => scheduled.filter(([name]) => name.endsWith(suffix)).at(-1);
	const lpfFreq = scheduled.find(([name, value]) => name.endsWith('.frequency') && value === 600);
	assert.ok(lpfFreq, 'the low-pass moves to 600');
	assert.equal(lpfFreq![2], 1.5);
	assert.deepEqual(at('.pan'), [at('.pan')![0], 1, 1.5]);
	assert.ok(scheduled.some(([name, value]) => name.endsWith('.gain') && value === 0.5));
	assert.ok(scheduled.some(([name, value]) => name.endsWith('.gain') && value === 0.4), 'room send');
	assert.ok(scheduled.some(([name, value]) => name.endsWith('.gain') && value === 0.2), 'delay send');
	scheduled.length = 0;
	bus.apply(2, {}, 0.5);
	assert.ok(scheduled.some(([name, value]) => name.endsWith('.frequency') && value === 20000), 'the filter opens again');
	assert.ok(scheduled.some(([name, value]) => name.endsWith('.pan') && value === 0), 'pan back to the middle');
});
