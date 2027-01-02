import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAUNCH_DEFAULTS } from '../../launchSettings.ts';
import { settingsView } from '../settingsPage.ts';
import { ScreenPainter } from './draw.ts';
import { messageMs, withMessage } from './message.ts';
import { devicePage, type ScreenView } from './view.ts';

/** Compared as bytes: the list of differences of two pictures takes half a minute. */
const same = (a: Uint8Array | Uint8ClampedArray, b: Uint8Array | Uint8ClampedArray) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));

const part = { text: 'bass', color: '#0091ff' };
const page = (more: Partial<Extract<ScreenView, { kind: 'page' }>> = {}): ScreenView => ({ kind: 'page', names: [], lower: [part, { ...part, text: 'hats' }], cells: [{ name: 'Cutoff', value: '1.20 kHz', color: '#0091ff', arc: [0, 0.5] }], ...more });

test('a choice shows the names after it, a switch its state, and neither has an arc', () => {
	const view = devicePage(settingsView('launch', { ...LAUNCH_DEFAULTS, quantization: '1/4', to: '1/16', swing: 0, record: 'off' }), { cards: [] }, { session: { parts: [] }, ring: { column: 0 }, fingers: new Set() });
	assert.ok(view.kind === 'page');
	const [mode, , select] = view.cells;
	assert.deepEqual([mode?.value, mode?.next, mode?.arc], ['Toggle', ['Repeat'], undefined]);
	assert.deepEqual([select?.value, select?.on, select?.arc, select?.next], ['On', true, undefined, undefined]);
});

test('a painter that only moved the levels gives the picture a new one draws', () => {
	const painter = new ScreenPainter();
	const quiet = painter.image(page({ levels: [0, 0] })).slice();
	for (const levels of [[0.5, 1], [0.1, 0]]) {
		assert.ok(same(painter.image(page({ levels })), new ScreenPainter().image(page({ levels }))));
		assert.ok(same(painter.frame(page({ levels })), new ScreenPainter().frame(page({ levels }))));
	}
	assert.ok(!same(painter.image(page({ levels: [0.1, 0] })), quiet));
	assert.ok(same(painter.image(page()), new ScreenPainter().image(page())), 'and without levels none are left');
});

test('a picture that is on its way does not change under the next one', () => {
	const painter = new ScreenPainter();
	const first = painter.frame(page({ levels: [0, 0] }));
	const copy = first.slice();
	painter.frame(page({ levels: [1, 1] }));
	assert.ok(same(first, copy));
});

test('a message takes the place of the controls for as long as it can be read', () => {
	const view = withMessage(page(), 'pick a part first');
	assert.equal(view.kind === 'page' && view.message, 'Pick a part first');
	assert.ok(!same(new ScreenPainter().image(view), new ScreenPainter().image(page())));
	assert.deepEqual(withMessage({ kind: 'text', title: 'strdltn', line: 'old' }, 'new'), { kind: 'text', title: 'strdltn', line: 'New' });
	assert.equal(withMessage(page(), undefined).kind, 'page');
	assert.ok(messageMs('Tempo: 120 BPM') < messageMs('x'.repeat(80)) && messageMs('x'.repeat(999)) <= 5000);
});
