import assert from 'node:assert/strict';
import test from 'node:test';
import { type MixerModel, readChains } from '../chains.ts';
import { must } from '../must.ts';
import { delayCycles } from './sendPictures.ts';
import { orbitPeers, partMidi, rackCps } from './songFacts.ts';

const model = (code: string): MixerModel => {
	const read = readChains(code);
	assert.ok(!('error' in read));
	return read;
};

test('the pictures run at the tempo the code sets, else at the clock, else at 0.5', () => {
	assert.equal(rackCps(model('setcpm(120/4)\n$a: s("bd")\n').tempo, 0.9), 0.5);
	assert.equal(rackCps(model('setcpm(130/4)\n$a: s("bd")\n').tempo, undefined), 130 / 240);
	assert.equal(rackCps(model('setcps(slider(.6, .2, 1))\n$a: s("bd")\n').tempo, 0.6), 0.6);
	assert.equal(rackCps(undefined, undefined), 0.5);
	assert.equal(rackCps(undefined, 0), 0.5);
});

test('the other parts on an orbit, by name; orbit 1 is everyone without one', () => {
	const chains = model('$a: s("bd")\n$b: s("hh").orbit(2)\n$c: note("c").orbit(2)\n$d: s("cp")\n').chains;
	assert.deepEqual(orbitPeers(chains, 1), ['c']);
	assert.deepEqual(orbitPeers(chains, 0), ['d']);
	assert.deepEqual(orbitPeers(model('$a: s("bd").orbit("<1 2>")\n$b: s("hh")\n').chains, 0), []);
});

test("each part's MIDI out and in", () => {
	const midi = partMidi('$a: note("c").midi(\'IAC\').midichan(3)\n$b: s("bd")\n', [0, 1]);
	assert.deepEqual(must(midi.get(0), 'a').out, { port: 'IAC', channel: 3 });
	assert.deepEqual(midi.get(1), {});
});

test('a delay in seconds is put on the song\'s cycles', () => {
	assert.equal(delayCycles({ mix: 1, feedback: 0.5, time: 0.5, unit: 'seconds' }, 0.5), 0.25);
	assert.equal(delayCycles({ mix: 1, feedback: 0.5, time: 3 / 16, unit: 'cycles' }, 2), 3 / 16);
});
