import assert from 'node:assert/strict';
import test from 'node:test';
import { ScopeTally } from './scopeTally.ts';

test('the tally counts frames, keeps the last meters and logs once every 2 seconds', () => {
	const tally = new ScopeTally();
	const first = tally.add([{ chain: '$a', level: 0.5, peak: [-6, -7] }, { chain: '', level: 0.2 }], 5000);
	assert.equal(first, 'mixer: levels 1 frames in 2 s, chains $a (song), peak 0.500');
	assert.equal(tally.add([{ chain: '$a', level: 0.9 }], 6000), undefined);
	assert.equal(tally.add([{ chain: '$a', level: 0.1, peak: [-1, null] }], 7001), 'mixer: levels 2 frames in 2 s, chains $a, peak 0.900');
	assert.deepEqual([tally.frames, tally.lastScopes, tally.meterPeaks], [3, 1, { $a: [-1, null] }]);
});

test('the tally keeps the chains of the last frame: a part whose strip went away is not in it', () => {
	const tally = new ScopeTally();
	tally.add([{ chain: '@master', level: 0, peak: [-3, -3] }, { chain: '$bass', level: 0.4, peak: [-9, -9] }], 0);
	tally.add([{ chain: '@master', level: 0, peak: [-3, -3] }], 50);
	assert.deepEqual(tally.lastChains, ['@master']);
});
