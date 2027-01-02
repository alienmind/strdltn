import assert from 'node:assert/strict';
import test from 'node:test';
import { diffHunks, diffLines } from './diff.ts';

const side = (before: string, after: string, kind: 'removed' | 'added') => diffLines(before, after).filter((line) => line.kind !== (kind === 'removed' ? 'added' : 'removed')).map(({ text }) => text);

test('both texts can be read back from the lines, whatever changed', () => {
	let seed = 7;
	const next = (most: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % most;
	for (let round = 0; round < 300; round++) {
		const text = () => Array.from({ length: next(12) }, () => 'abcd'[next(4)]);
		const [before, after] = [text(), text()];
		assert.deepEqual(side(before.join('\n'), after.join('\n'), 'removed'), before.length ? before : []);
		assert.deepEqual(side(before.join('\n'), after.join('\n'), 'added'), after.length ? after : []);
	}
});

test('one changed line is one removed and one added', () => {
	const changed = diffLines('a\nb\nc\n', 'a\nB\nc\n').filter(({ kind }) => kind !== 'same');
	assert.deepEqual(changed, [{ kind: 'removed', text: 'b' }, { kind: 'added', text: 'B' }]);
});

test('places far apart are two hunks with the lines they start at', () => {
	const before = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
	const after = before.with(4, 'five').toSpliced(25, 0, 'new');
	const hunks = diffHunks(before.join('\n'), after.join('\n'));
	assert.deepEqual(hunks.map(({ before: from, after: to, lines }) => [from, to, lines.length]), [[2, 2, 8], [23, 23, 7]]);
	assert.equal(diffHunks(before.join('\n'), before.join('\n')).length, 0);
});

test('two places near each other are one hunk, with no line twice', () => {
	const before = Array.from({ length: 12 }, (_, i) => String(i));
	const [only, ...others] = diffHunks(before.join('\n'), before.with(3, 'x').with(7, 'y').join('\n'));
	assert.equal(others.length, 0);
	assert.equal(only!.lines.filter(({ kind }) => kind !== 'added').length, 11);
});

test('a text that is new or all different still comes out', () => {
	assert.deepEqual(diffLines('', 'a\nb'), [{ kind: 'added', text: 'a' }, { kind: 'added', text: 'b' }]);
	const many = (name: string) => Array.from({ length: 3000 }, (_, i) => `${name}${i}`).join('\n');
	assert.equal(diffLines(many('a'), many('b')).length, 6000);
});
