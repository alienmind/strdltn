import assert from 'node:assert/strict';
import test from 'node:test';
import { upstreamSong } from '../test/upstream.ts';
import { curveAt, curveOfText, drawLine, drawnValue, flatCurve, nextLength, readCurve, resizeCurve, topOf, writeCurve } from './valueCurve.ts';

const GROWL = '<0.12@4 0.18@4 0.22 0.26 0.3>';
const known = (name: string) => name === 'gain';

test('a value per bar is read and written the same', () => {
	const curve = readCurve(GROWL);
	assert.deepEqual(curve, { unit: 'bar', cells: [0.12, 0.12, 0.12, 0.12, 0.18, 0.18, 0.18, 0.18, 0.22, 0.26, 0.3] });
	assert.equal(writeCurve(curve!), GROWL);
	assert.equal(writeCurve(readCurve('<0.2!3 .5>')!), '<0.2@3 0.5>');
});

test('a value per step is read and written the same', () => {
	const curve = readCurve('[.14 .09 .14 .14]*4');
	assert.equal(curve?.unit, 'step');
	assert.equal(curve?.cells.length, 16);
	assert.equal(writeCurve(curve!), '[0.14 0.09 0.14 0.14]*4');
	assert.equal(writeCurve({ unit: 'step', cells: [1, 0.5, 1, 0.7] }), '1 0.5 1 0.7');
});

test('what is no plain list of numbers is no curve', () => {
	for (const text of ['c2 eb2', '<0.1 [0.2 0.3]>', '0.1 ~ 0.2', '<A@4 B>', '', '0.1, 0.2', '0.5?']) assert.equal(readCurve(text), undefined, text);
});

test('upstream plays what is written, bar by bar', async () => {
	const cells = [0.1, 0.1, 0.4, 0.25, 0.25, 0.25];
	const song = await upstreamSong(`$a: s("bd").gain("${writeCurve({ unit: 'bar', cells })}")`, 6);
	assert.equal(song.error, undefined);
	assert.deepEqual(song.parts[0]?.haps.map((h) => h.value.gain), cells);
});

test('the list under the pointer is found, in a call and in a const', () => {
	const code = `const levels = "${GROWL}"\n$growl: note("c2 c3").gain("${GROWL}").lpf(400)\n$sub: note("c1").gain(.5).orbit(2)`;
	const at = (text: string, from = 0) => curveAt(code, code.indexOf(text, from) + 2, 8, known);
	assert.equal(at('"<0.12')?.name, 'levels');
	const gain = at('gain("<');
	assert.equal(gain, undefined);
	const inCall = curveAt(code, code.indexOf('.gain("') + 9, 8, known);
	assert.equal(inCall?.name, 'gain');
	assert.equal(code.slice(inCall!.from, inCall!.to), GROWL);
	assert.equal(at('c2 c3'), undefined);
	const plain = at('.gain(.5)');
	assert.equal(code.slice(plain!.from, plain!.to), '.5');
	assert.deepEqual([plain!.quoted, plain!.curve.cells.length, plain!.curve.cells[0]], [false, 8, 0.5]);
	assert.equal(at('.orbit(2)'), undefined);
	assert.equal(at('.lpf(400)'), undefined);
});

test('the hand draws a line over the cells it passes', () => {
	assert.deepEqual(drawLine([0, 0, 0, 0, 0], { cell: 1, value: 1 }, { cell: 3, value: 0 }), [0, 1, 0.5, 0, 0]);
	assert.deepEqual(drawLine([0, 0, 0], { cell: 2, value: 1 }, { cell: 0, value: 0 }), [0, 0.5, 1]);
	assert.deepEqual(drawLine([0, 0], { cell: 1, value: 0.3 }, { cell: 1, value: 0.7 }), [0, 0.7]);
	assert.deepEqual(drawLine([0, 0], { cell: 1, value: 1 }, { cell: 4, value: 1 }), [0, 1]);
});

test('the drawing is as high as the values need', () => {
	assert.equal(topOf([0.12, 0.42]), 1);
	assert.equal(topOf([0.9], 1), 1);
	assert.equal(topOf([0]), 1);
	assert.equal(topOf([1200]), 2000);
	assert.equal(drawnValue(0.23456, 1), 0.23);
	assert.equal(drawnValue(812.4, 2000), 820);
	assert.equal(drawnValue(0.0875, 0.2), 0.088);
});

test('more bars go on as the last one, more steps keep the shape', () => {
	assert.deepEqual(resizeCurve({ unit: 'bar', cells: [1, 2] }, 4).cells, [1, 2, 2, 2]);
	assert.deepEqual(resizeCurve({ unit: 'bar', cells: [1, 2, 3] }, 2).cells, [1, 2]);
	assert.deepEqual(resizeCurve({ unit: 'step', cells: [1, 2] }, 4).cells, [1, 1, 2, 2]);
});

test('a value of the code is a curve only as a list in quotes', () => {
	assert.equal(curveOfText('"<0.1 0.2>"')?.cells.length, 2);
	for (const text of [undefined, 'sine.range(0, 1)', '0.5', '"c2 e2"']) assert.equal(curveOfText(text), undefined, text);
});

test('longer and shorter: a bar each, or the next cut of a bar', () => {
	assert.equal(nextLength(flatCurve(1, 8), 1), 9);
	const steps = { unit: 'step' as const, cells: new Array<number>(16).fill(1) };
	assert.deepEqual([nextLength(steps, 1), nextLength(steps, -1)], [32, 8]);
	assert.equal(nextLength({ unit: 'step', cells: new Array<number>(32).fill(1) }, 1), 32);
});
