import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readClipSource } from './clip.ts';
import { sequenceEdits, type SequenceChange } from './rack/drums.ts';
import { readDrums } from './steps.ts';
import { readVelocity } from './stepVelocity.ts';

const after = (sound: string, ...changes: SequenceChange[]): string =>
	changes.reduce((code, change) => {
		const result = sequenceEdits(code, 0, undefined, change);
		assert.ok('edits' in result, JSON.stringify(result));
		return [...result.edits].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);
	}, `$d: s(${sound})`);

const rows = (code: string) => {
	const source = readClipSource(code, 0);
	const drums = source && readDrums(source);
	assert.ok(drums && !('error' in drums), JSON.stringify(drums));
	return drums.rows;
};

test('a softer step is in the code, and a row at full velocity stays as short as it was', () => {
	const soft = after('"bd*4"', { row: 0, step: 4, velocity: 0.5 });
	assert.equal(soft, '$d: s("bd*4".velocity("1 0.5 1 1"))');
	assert.equal(rows(soft)[0]?.velocity?.[4], 0.5);
	assert.equal(after(soft.slice(6, -1), { row: 0, step: 4, velocity: 1 }), '$d: s("bd*4")');
});

test('only the row with a softer hit is a string of its own', () => {
	assert.equal(after('"bd*4, hh*2"', { row: 1, step: 0, velocity: 0.6 }, { row: 1, step: 8, velocity: 0.6 }), '$d: s(stack("bd*4", "hh*2".velocity(0.6)))');
});

test('a step that comes in has the velocity of the pad, one that goes takes it along', () => {
	const soft = after('"bd"', { row: 0, step: 8, velocity: 0.7 });
	assert.equal(soft, '$d: s("bd*2".velocity("1 0.7"))');
	assert.equal(after(soft.slice(6, -1), { row: 0, step: 8 }), '$d: s("bd")');
});

test('the velocity comes before the calls that move the hits', () => {
	const code = after('"hh*4"', { row: 0, step: 0, velocity: 0.5 }, { row: 0, dir: 'backward' }, { row: 0, muted: true });
	assert.match(code, /\.velocity\("[^"]*"\)\.rev\(\)\.hush\(\)/);
	assert.equal(rows(code)[0]?.dir, 'backward');
});

test('a row with a length of its own has its velocities in the same loop', () => {
	const code = after('"{bd ~ bd ~ ~}%16"', { row: 0, step: 2, velocity: 0.25 });
	assert.equal(code, '$d: s("{bd ~ bd ~ ~}%16".velocity("{1 ~ 0.25 ~ ~}%16"))');
	assert.deepEqual(rows(code)[0]?.velocity, [1, 1, 0.25, 1, 1]);
	const longer = after(code.slice(6, -1), { row: 0, length: 10 });
	assert.deepEqual(rows(longer)[0]?.velocity?.slice(0, 4), [1, 1, 0.25, 1]);
});

test('a row twice as long, and a hit played again softer', () => {
	const code = after('"bd*2".velocity("1 .5")', { row: 0, double: true });
	assert.deepEqual(rows(code)[0]?.hits.flatMap((hit, i) => (hit ? [rows(code)[0]?.velocity?.[i]] : [])), [1, 0.5, 1, 0.5]);
	assert.equal(after('"bd*2"', { hits: [{ sound: 'bd', cycle: 0, velocity: 0.52 }], grid: 16 }), '$d: s("bd*2".velocity("0.5 1"))');
});

test('what a hand writes is read, and what the steps cannot hold is not', () => {
	assert.deepEqual(readVelocity('.8'), { all: 0.8 });
	assert.equal(readVelocity('"<1 .5>"'), undefined);
	assert.equal(readVelocity('sine'), undefined);
	const source = readClipSource('$d: s("hh*8".velocity("<1 .5>"))', 0);
	assert.ok(source && 'error' in readDrums(source));
});
