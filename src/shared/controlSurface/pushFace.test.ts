import { test } from 'node:test';
import assert from 'node:assert/strict';
import { virtualSurfaceProblem } from '../virtualSurface.ts';
import type { LightTarget } from './model.ts';
import { push } from './push.ts';
import { buttonLight, BUTTONS, KNOBS, lightHex, PADS, PLATE, SCREEN, STRIP } from './pushFace.ts';
import { ScreenPainter } from './screen/draw.ts';

const boxes = [...BUTTONS.map(({ name, x, y, width, height }) => ({ name, x, y, width, height })), { name: 'screen', ...SCREEN }, { name: 'strip', ...STRIP }, { name: 'pads', x: PADS.x, y: PADS.y, width: PADS.pitchX * 7 + PADS.width, height: PADS.pitchY * 7 + PADS.height }, ...KNOBS.map(({ name, x, y, radius }) => ({ name, x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius }))];

test('no control covers another one or leaves the plate', () => {
	const near = 0.01;
	for (const [i, a] of boxes.entries()) {
		assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.width <= PLATE.width && a.y + a.height <= PLATE.height, a.name);
		for (const b of boxes.slice(i + 1)) {
			const apart = a.x + a.width <= b.x + near || b.x + b.width <= a.x + near || a.y + a.height <= b.y + near || b.y + b.height <= a.y + near;
			// The arrows lie on the corners of a cross.
			assert.ok(apart || [a, b].every(({ name }) => /^(Octave|Page|Up|Down|Left|Right|Select)/.test(name)), `${a.name} and ${b.name}`);
		}
	}
});

test('each controller is one button, and every light of the profile has one', () => {
	const controllers = new Set(BUTTONS.map(({ controller }) => controller));
	assert.equal(controllers.size, BUTTONS.length);
	const targets: LightTarget[] = [
		...(['add', 'swap', 'undo', 'notes', 'session', 'record'] as const).map((name): LightTarget => ({ kind: 'button', name })),
		...(['mute', 'delete', 'stop'] as const).map((key): LightTarget => ({ kind: 'hold', key })),
		...(['up', 'down', 'left', 'right'] as const).map((direction): LightTarget => ({ kind: 'move', direction })),
		...([-1, 1] as const).map((by): LightTarget => ({ kind: 'page', by })),
		...(['devices', 'faders'] as const).map((view): LightTarget => ({ kind: 'view', view })),
		...[0, 7].flatMap((index): LightTarget[] => [{ kind: 'device', index }, { kind: 'lower', index }, { kind: 'scene', row: index }]),
		{ kind: 'play' },
	];
	// Only a Push 2 has these two.
	const missing = targets.flatMap((target) => push('Push 3').light(target, { hex: '#ffffff' })).map(([, controller = -1]) => controller).filter((controller) => !controllers.has(controller));
	assert.deepEqual(missing, [52, 53]);
});

test('a light has the color the device was told', () => {
	const red = push('Push 3').light({ kind: 'pad', column: 0, row: 0 }, { hex: '#ff4032', dim: true })[0]?.[2] ?? 0;
	assert.deepEqual(lightHex(red), { hex: '#ff4032', dim: true });
	assert.equal(lightHex(0), undefined);
	assert.deepEqual([buttonLight(118, 127), buttonLight(118, 16), buttonLight(118, 0)], [{ hex: '#ffffff', dim: false }, { hex: '#ffffff', dim: true }, undefined]);
});

test('the picture for a page is opaque and as large as the display', () => {
	const image = new ScreenPainter().image({ kind: 'text', title: 'Devices', line: '' });
	assert.equal(image.length, 960 * 160 * 4);
	assert.ok(image.every((value, i) => i % 4 !== 3 || value === 255));
	assert.ok(image.some((value, i) => i % 4 === 0 && value > 200), 'white letters');
});

test('only bytes come from the page', () => {
	assert.equal(virtualSurfaceProblem({ type: 'hand', messages: [[0x90, 36, 100]] }), undefined);
	assert.ok(virtualSurfaceProblem({ type: 'hand', messages: [[999]] }));
	assert.ok(virtualSurfaceProblem({ type: 'hand', messages: 'x' }));
});
