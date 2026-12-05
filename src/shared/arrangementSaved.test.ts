import assert from 'node:assert/strict';
import test from 'node:test';
import { readArrangementSaved } from './arrangementSaved.ts';

test('nothing saved gives follow and snap on, no zoom, nothing folded, automation in lanes', () => {
	assert.deepEqual(readArrangementSaved(undefined), { follow: true, snap: true, folded: [], autoShow: 'lanes' });
	assert.deepEqual(readArrangementSaved('junk'), { follow: true, snap: true, folded: [], autoShow: 'lanes' });
});

test('a saved state comes back as it was written', () => {
	const saved = { zoom: 24, follow: false, snap: false, folded: ['lpf', 'gain'], autoShow: 'parts' };
	assert.deepEqual(readArrangementSaved(saved), saved);
});

test('a saved zoom of 0 is still a zoom', () => {
	assert.equal(readArrangementSaved({ zoom: 0 }).zoom, 0);
});

test('fields of the wrong type fall back to the defaults', () => {
	assert.deepEqual(readArrangementSaved({ zoom: 'big', follow: 1, snap: null, folded: ['lpf', 3], autoShow: 'above' }), { follow: true, snap: true, folded: ['lpf'], autoShow: 'lanes' });
});
