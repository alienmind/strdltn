import assert from 'node:assert/strict';
import test from 'node:test';
import type { RackView } from '../devices.ts';
import { sameRackView } from './sameView.ts';

/** A Rack of one `lpf` card at `shift` characters further down the song. */
function rack(shift: number, more: Partial<RackView> = {}): RackView {
	return {
		chain: 0,
		name: 'bass',
		label: '$bass',
		cards: [
			{
				id: 'lpf',
				kind: 'lpf',
				title: 'Filter',
				section: 'audio',
				order: 1,
				bypassed: false,
				bypassable: true,
				calls: [{ name: 'lpf', from: 40 + shift, to: 50 + shift }],
				params: [
					{ name: 'lpf', label: 'Freq', kind: 'literal', value: 800, min: 20, max: 20000, def: 800, from: 45 + shift, to: 48 + shift },
					{ name: 'lpq', label: 'Q', kind: 'missing', min: 0, max: 50, def: 1, insert: { at: 48 + shift, before: ', ' } },
				],
			},
		],
		pieces: [{ name: 'lpf', text: '.lpf(800)', full: '.lpf(800)', card: 'lpf', bypassed: false }],
		addable: [],
		song: 'demo.strudel',
		playing: true,
		...more,
	};
}

test('a Rack moved in the code by an edit above it is the same Rack', () => {
	assert.equal(sameRackView(rack(0), rack(12)), true);
});

test('a change the Rack draws is not the same', () => {
	const turned = rack(0);
	turned.cards[0]!.params[0]!.value = 1200;
	assert.equal(sameRackView(rack(0), turned), false);
	assert.equal(sameRackView(rack(0), rack(0, { playing: false })), false);
	assert.equal(sameRackView(rack(0), rack(0, { stale: true })), false);
	assert.equal(sameRackView(rack(0), rack(0, { color: '#ff0000' })), false);
	const inserted = rack(0);
	inserted.cards[0]!.params[1]!.insert = { at: 48, before: '' };
	assert.equal(sameRackView(rack(0), inserted), false);
	const fewer = rack(0);
	fewer.cards = [];
	assert.equal(sameRackView(rack(0), fewer), false);
});

test('a key holding undefined is the same as no key', () => {
	assert.equal(sameRackView(rack(0, { stale: undefined }), rack(0)), true);
});

test('a from, to or at outside the places in the code is a change', () => {
	assert.equal(sameRackView(rack(0, { pads: { from: 36, at: 38 } }), rack(0, { pads: { from: 36, at: 38 } })), true);
	assert.equal(sameRackView(rack(0, { pads: { from: 36 } }), rack(0, { pads: { from: 37 } })), false);
	assert.equal(sameRackView(rack(0, { pads: { at: 38 } }), rack(0, { pads: { at: 40 } })), false);
});

test('a bypassed card moved in the code is the same', () => {
	const moved = (shift: number) => {
		const view = rack(shift);
		view.cards[0]!.comment = { from: 30 + shift, to: 60 + shift };
		return view;
	};
	assert.equal(sameRackView(moved(0), moved(7)), true);
	assert.equal(sameRackView(moved(0), rack(0)), false);
});

test('a modulator moved in the code is the same, one mapped elsewhere is not', () => {
	const moved = (shift: number, target = 'lpf') => {
		const view = rack(shift);
		Object.assign(view.cards[0]!, { target, mapPlace: { from: 30 + shift, to: 35 + shift, before: '', after: '' } });
		return view;
	};
	assert.equal(sameRackView(moved(0), moved(7)), true);
	assert.equal(sameRackView(moved(0), moved(0, 'pan')), false);
});
